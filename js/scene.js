/* Breakwater // MainScene — game logic, combat, bots, grenades, VFX, FOV overlay */
window.CS = window.CS || {};

CS.requestStart = function () {
  if (CS.scene) {
    CS.scene.startGame();
  } else {
    CS.pendingStart = true;
  }
};

CS.MainScene = class extends Phaser.Scene {
  constructor() { super('main'); }

  preload() {
    if (!this.textures.exists('concrete')) this.load.image('concrete', 'assets/concrete.webp');
  }

  create() {
    if (CS.pendingMap || CS.pendingMapMult) {
      const requestedMap = CS.pendingMap || CS.Settings.map || 'depot';
      this.mapId = CS.MAPS[requestedMap] ? requestedMap : 'depot';
      this.mapMult = CS.pendingMapMult || 1;
      CS.Settings.map = this.mapId;
      CS.setMap(this.mapId, this.mapMult);
      CS.pendingMap = null;
      CS.pendingMapMult = null;
      CS.game.scale.resize(CS.VIEW_W, CS.VIEW_H);
      window.dispatchEvent(new Event('resize'));
    } else if (this.mapMult == null) {
      this.mapMult = 1;
      this.mapId = CS.MAPS[CS.Settings.map] ? CS.Settings.map : 'depot';
      CS.Settings.map = this.mapId;
      CS.setMap(this.mapId, this.mapMult);
    }
    CS.Sprites.build(this);
    this.elapsed = 0;
    this.state = 'menu';
    this.physics.world.setBounds(0, 0, CS.WORLD_W, CS.WORLD_H);

    this.wallBodies = [];
    for (const w of CS.Walls) {
      const zone = this.add.zone(w.x + w.w / 2, w.y + w.h / 2, w.w, w.h);
      this.physics.add.existing(zone, true);
      this.wallBodies.push(zone);
    }

    // ---- dynamic layer objects ----
    this.hpGfx = this.add.graphics().setDepth(41);
    this.vfxGfx = this.add.graphics().setDepth(50);
    this.decals = [];
    this.bloodDecals = [];
    this._pipKey = null;
    // ---- overlay canvas (FOV darkness, tracers, flashes, grenades) ----
    this.overlay = document.getElementById('fx-overlay');
    this.octx = this.overlay.getContext('2d');
    this.overlay.width = CS.VIEW_W; this.overlay.height = CS.VIEW_H;
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = Math.ceil(CS.VIEW_W / 2);
    this.lightCanvas.height = Math.ceil(CS.VIEW_H / 2);
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.vis = new CS.Visibility();
    this.visInstances = [this.vis];
    this.allyPolys = [];
    this.applyDayParams();
    CS.Port.build(this);

    // ---- input refs ----
    this.ui = {
      hp: document.getElementById('hp-text'),
      hpFill: document.getElementById('health-fill'),
      hpStatus: document.getElementById('hp-status'),
      ammo: document.getElementById('ammo-text'),
      ammoPips: document.getElementById('ammo-pips'),
      weaponName: document.getElementById('weapon-name'),
      grenadeInfo: document.getElementById('grenade-info'),
      grenadePips: document.getElementById('grenade-pips'),
      scoreProgressFill: document.getElementById('score-progress-fill'),
      slots: document.querySelectorAll('.wslot'),
      scoreBlue: document.getElementById('score-blue'),
      scoreRed: document.getElementById('score-red'),
      bots: document.getElementById('bots-text'),
      feed: document.getElementById('killfeed'),
      vignette: document.getElementById('vignette'),
      kia: document.getElementById('kia-note'),
      stage: document.getElementById('stage'),
    };

    // ---- player ----
    this.player = CS.makeActor(this, { x: CS.PLAYER_SPAWN.x, y: CS.PLAYER_SPAWN.y, team: 'blue', speed: 235, human: true });
    this.player.nameText = null;
    this.physics.add.collider(this.player.sprite, this.wallBodies);
    this.playerAura = this.add.image(0, 0, 'glow').setDepth(24).setBlendMode(Phaser.BlendModes.ADD);

    this.bots = [];
    this.bullets = [];
    this.particles = [];
    this.flashes = [];
    this.impactFlashes = [];
    this.blasts = [];
    this.grenadeList = [];
    this.swings = [];
    this.damageIndicators = [];
    this.muzzleIllum = 0; this.muzzleIllumMax = 0.14; this.muzzleIllumR = 460;
    this.netRole = CS.Net.role || null; this.guestActor = null; this.remoteInput = null;
    this.snapT = 0; this.inputT = 0;
    this.targeting = false;
    this.scoreBlue = 0; this.scoreRed = 0;
    this.trauma = 0;
    this.vignetteFlash = 0;
    this.hitmarkerT = 0;

    // ambient dust motes
    this.motes = [];
    for (let i = 0; i < 60; i++) {
      this.motes.push({
        x: Math.random() * CS.WORLD_W, y: Math.random() * CS.WORLD_H,
        vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8 - 3,
        size: 1 + Math.random() * 1.4, phase: Math.random() * Math.PI * 2,
      });
    }

    this.camera = this.cameras.main;
    this.camera.setBounds(0, 0, CS.WORLD_W, CS.WORLD_H);
    this.camera.setZoom(1);
    if (!CS.pendingStart) this.resetGame();
    this.updateCamera(0, true);
    CS.scene = this; // debug/testing handle
    if (CS.pendingStart) {
      CS.pendingStart = false;
      this.startGame();
    }
  }

  // ================= GAME FLOW =================
  resetGame() {
    this.scoreBlue = 0; this.scoreRed = 0;
    this.bullets.length = 0; this.particles.length = 0;
    this.flashes.length = 0; this.blasts.length = 0; this.grenadeList.length = 0; this.impactFlashes.length = 0;
    this.swings.length = 0; this.damageIndicators.length = 0; this.muzzleIllum = 0;
    this.targeting = false; this.trauma = 0;
    this.physics.resume();
    this.hitmarkerT = 0;
    document.getElementById('walk').setAttribute('aria-pressed','false');
    this.guestActor = null; this.remoteInput = null;
    for (const d of this.decals) d.destroy();
    this.decals.length = 0;
    for (const d of this.bloodDecals) d.destroy();
    this.bloodDecals.length = 0;
    this.ui.feed.innerHTML = '';

    const usedSpawns = [];
    const playerAnchor = CS.DEPLOYMENT_ANCHORS[2];
    const playerSpawn = CS.Net.role === 'guest'
      ? [CS.PLAYER_SPAWN.x, CS.PLAYER_SPAWN.y]
      : CS.openPointNear(playerAnchor[0] * CS.WORLD_W, playerAnchor[1] * CS.WORLD_H, 16, usedSpawns)
        || [CS.PLAYER_SPAWN.x, CS.PLAYER_SPAWN.y];
    usedSpawns.push(playerSpawn);
    const p = this.player;
    p.sprite.setPosition(playerSpawn[0], playerSpawn[1]);
    p.x = playerSpawn[0]; p.y = playerSpawn[1];
    p.sprite.setVelocity(0, 0);
    if (p.sprite.body) p.sprite.body.enable = CS.Net.role !== 'guest';
    p.hp = 100; p.alive = true; p.kills = 0; p.deaths = 0;
    p.weaponSlot = 1; p.reloading = false; p.fireCd = 0; p.bloom = 0;
    p.invuln = 2; p.respawnT = 0; p.grenades = 2;
    p.loadouts = { 1: { ammo: 30, reserve: 120 }, 2: { ammo: 7, reserve: 35 } };
    this.applyLoadout(p);
    p.sprite.setTexture('soldier_blue_m4');
    p.sprite.setVisible(true); p.shadow.setVisible(true);

    for (const b of this.bots) {
      if (b.collider) b.collider.destroy();
      b.sprite.destroy(); b.shadow.destroy();
      if (b.nameText) b.nameText.destroy();
      if (b.aura) b.aura.destroy();
    }
    this.bots = [];
    this.visInstances = [this.vis];
    if (CS.Net.role === 'guest') { this.guestActor = null; this.updateHUD(); return; }
    const diff = CS.DIFFICULTY[CS.Settings.difficulty] || CS.DIFFICULTY.normal;
    const redNames = ['VIPER', 'GHOST', 'RAVEN', 'HAVOC', 'NOMAD', 'SPECTRE', 'ONYX'];
    const blueNames = ['ALPHA', 'BRAVO', 'DELTA', 'ECHO', 'FOXTROT'];
    const eliteIdx = CS.Settings.redBots > 0 ? Math.floor(Math.random() * CS.Settings.redBots) : -1;
    const profileOffset = Math.floor(Math.random() * CS.BOT_PROFILES.length);
    let botIndex = 0;
    const spawnBot = (team, i, name) => {
      const sp = this.pickInitialSpawn(team, usedSpawns, (team === 'red' ? 1 : 0) + 2*(i%2));
      usedSpawns.push(sp);
      const profile = CS.BOT_PROFILES[(botIndex + profileOffset) % CS.BOT_PROFILES.length];
      botIndex++;
      const bot = CS.makeActor(this, {
        x: sp[0], y: sp[1], team, name,
        speed: (150 + Math.random() * 40) * diff.speed * profile.speed,
        accuracy: Math.min(0.95, (0.5 + Math.random() * 0.25) * diff.aim * profile.accuracy),
      });
      bot.profile = profile.name;
      bot.state = profile.name === 'rusher' ? 'hunt' : 'patrol';
      bot.patrolDuration = profile.patrol + Math.random() * 2;
      bot.initialScan = profile.scan ? profile.scan + Math.random() * 2 : 0;
      bot.collider = this.physics.add.collider(bot.sprite, this.wallBodies);
      bot.dmgMult = diff.dmg;
      bot.diff = diff;
      bot.flow = new CS.FlowField(32);
      bot.flowT = Math.random() * 0.4;
      bot.target = null; bot.targetT = 0;
      if (team === 'blue') {
        // allied optics: own visibility polygon, shared with the player
        bot.vis = new CS.Visibility();
        bot.vis.rays = 100;
        this.visInstances.push(bot.vis);
      }
      if (team === 'red' && i === eliteIdx) {
        bot.elite = true;
        bot.maxHp = 150; bot.hp = 150;
        bot.accuracy = Math.min(0.95, bot.accuracy + 0.12);
        bot.dmgMult *= 1.25;
        bot.nameText.setText('★ ' + bot.name).setColor('#ffd970');
        bot.aura = this.add.image(bot.x, bot.y, 'glow').setDepth(24)
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd970).setScale(1.25).setAlpha(0.4);
      }
      this.bots.push(bot);
    };
    for (let i = 0; i < CS.Settings.redBots; i++) spawnBot('red', i, redNames[i % redNames.length]);
    for (let i = 0; i < CS.Settings.blueBots; i++) spawnBot('blue', i, blueNames[i % blueNames.length]);
    for (const bot of this.bots) {
      const patrol = this.choosePatrolTarget(bot, usedSpawns);
      bot.patrolTarget = patrol;
      bot.patrolT = bot.patrolDuration;
      bot.scanning = bot.initialScan;
      bot.angle = Math.atan2(patrol.y - bot.y, patrol.x - bot.x);
      bot.aimAngle = bot.angle;
      bot.scanBase = bot.angle;
      bot.sprite.setRotation(bot.angle);
      bot.flowT = 0;
    }
    if (this.netRole === 'host' && CS.Net.guestConnected) { this.guestActor = null; this.onGuestJoined(); }
    this.updateHUD();
  }

  startGame() {
    CS.SFX.init();
    CS.SFX.ambientStart();
    this.netRole = CS.Net.role;
    CS.Input.keys = {}; CS.Input.mouse.down = CS.Input.mouse.justDown = false;
    const map = CS.MAPS[CS.Settings.map] ? CS.Settings.map : 'depot';
    CS.Settings.map = map;
    const mult = CS.MAP_SCALES[CS.Settings.mapSize] || 1;
    if (map !== this.mapId || mult !== this.mapMult) {
      // full scene restart to rebuild the selected map at the new scale
      CS.pendingMap = map;
      CS.pendingMapMult = mult;
      CS.pendingStart = true;
      this.scene.restart();
      return;
    }
    this.resetGame();
    this.updateCamera(0, true);
    this.state = 'playing';
    this.night = Number(CS.Settings.timeOfDay === 'night');
    document.getElementById('end-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.body.classList.add('deployed');
    document.getElementById('start-screen').classList.add('hidden');
  }

  endGame(won) {
    this.state = 'over';
    this.physics?.pause();
    this.targeting = false;
    document.getElementById('end-title').textContent = won ? 'VICTORY' : 'DEFEAT';
    document.getElementById('end-title').style.color = won ? 'var(--phosphor)' : 'var(--red)';
    document.getElementById('end-stats').innerHTML =
      `FINAL SCORE &nbsp; <span class="win">${this.scoreBlue}</span> : <span class="lose">${this.scoreRed}</span><br>` +
      `YOUR FRAGS: ${this.player.kills} &nbsp;//&nbsp; DEATHS: ${this.player.deaths}`;
    document.getElementById('end-screen').classList.remove('hidden');
  }

  // ================= WEAPONS =================
  applyLoadout(a) {
    const w = CS.Weapons[a.weaponSlot];
    if (w.melee) { a.ammo = 0; a.reserve = 0; return; }
    a.ammo = a.loadouts[a.weaponSlot].ammo;
    a.reserve = a.loadouts[a.weaponSlot].reserve;
  }
  stashLoadout(a) {
    const w = CS.Weapons[a.weaponSlot];
    if (!w.melee) a.loadouts[a.weaponSlot] = { ammo: a.ammo, reserve: a.reserve };
  }
  switchWeapon(slot, a = this.player) {
    if (this.netRole === 'guest') { CS.Net.sendInput({kind:'slot',slot}); return; }
    if (this.state !== 'playing') return;
    const p = a;
    if (!p.alive || !CS.Weapons[slot] || slot === p.weaponSlot) return;
    this.stashLoadout(p);
    p.weaponSlot = slot;
    p.reloading = false;
    p.fireCd = Math.max(p.fireCd, 0.25);
    this.applyLoadout(p);
    p.sprite.setTexture(`soldier_blue_${CS.Weapons[slot].id}`);
    CS.SFX.click();
    this.updateHUD();
  }
  tryReload(a = this.player) {
    if (this.netRole === 'guest') { CS.Net.sendInput({kind:'reload'}); return; }
    if (this.state !== 'playing') return;
    const p = a, w = CS.Weapons[p.weaponSlot];
    if (!p.alive || w.melee || p.reloading || p.ammo >= w.mag || p.reserve <= 0) return;
    p.reloading = true; p.reloadT = w.reloadTime;
    CS.SFX.reload();
  }

  currentSpread(a = this.player) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    if (w.melee) return 0.01;
    if (this.netRole === 'guest' && p.netSpread != null) return p.netSpread;
    const spd = Math.hypot(p.sprite.body.velocity.x, p.sprite.body.velocity.y);
    const moveRatio = Math.min(1, spd / p.speed);
    return w.spreadBase + p.bloom + moveRatio * w.spreadMove;
  }

  // point under the cursor, capped at weapon range + elliptical dispersion radii
  getAimPoint(a = this.player, m = CS.Input.mouse) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    const baseAngle = Math.atan2(m.y - p.y, m.x - p.x);
    const aimDist = Math.max(30, Math.min(Math.hypot(m.x - p.x, m.y - p.y), w.range || 900));
    const dispA = Math.tan(this.currentSpread(a)) * aimDist + 6; // along the shot line
    return {
      tx: p.x + Math.cos(baseAngle) * aimDist,
      ty: p.y + Math.sin(baseAngle) * aimDist,
      dispA, dispP: dispA * 1.7, disp: (dispA + dispA * 1.7) / 2,
      aimDist, baseAngle,
    };
  }

  muzzlePoint(p,w) {
    const hit = CS.rayWall(p.x, p.y, p.angle, w.muzzle + 1);
    const d = Math.max(0, hit.dist - 1);
    return {x:p.x + Math.cos(p.angle)*d, y:p.y + Math.sin(p.angle)*d};
  }

  tryFire(a = this.player, aimOverride = null) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    if (!p.alive || p.reloading || p.fireCd > 0) return;
    if (w.melee) { this.meleeAttack(p); return; }
    if (p.ammo <= 0) { this.tryReload(p); CS.SFX.click(); return; }
    const {x:mx, y:my} = this.muzzlePoint(p, w);
    // fire at the cursor zone: bullet stops at the aim point, scatter = accuracy
    const aim = aimOverride || this.getAimPoint(p);
    // elliptical dispersion: tighter along the shot line, wider sideways
    const ca = Math.cos(aim.baseAngle), sn = Math.sin(aim.baseAngle);
    const offA = CS.scatter() * aim.dispA, offP = CS.scatter() * aim.dispP;
    const ix = aim.tx + ca * offA - sn * offP, iy = aim.ty + sn * offA + ca * offP;
    const bdx = ix - mx, bdy = iy - my;
    const blen = Math.hypot(bdx, bdy) || 1;
    this.bullets.push({
      x: mx, y: my, px: mx, py: my,
      vx: bdx / blen * w.bulletSpeed, vy: bdy / blen * w.bulletSpeed,
      team: 'blue', damage: w.damage, life: 1.6, owner: p,
      maxDist: blen, traveled: 0,
      aimX: aim.tx, aimY: aim.ty, disp: aim.disp,
    });
    p.ammo--; p.fireCd = w.interval;
    p.bloom = Math.min(w.bloomMax, p.bloom + w.bloomPerShot);
    this.flashes.push({ x: mx, y: my, angle: p.angle, t: 0.09, max: 0.09, team: 'blue' });
    for (let i = 0; i < 3; i++) {
      this.particles.push({ type: 'dust', x: mx, y: my, vx: Math.cos(p.angle) * (40 + Math.random() * 60) + (Math.random() - 0.5) * 30, vy: Math.sin(p.angle) * (40 + Math.random() * 60) + (Math.random() - 0.5) * 30, life: 0.4, maxLife: 0.4, size: 3 + Math.random() * 4, friction: 0.9 });
    }
    // muzzle flash briefly lights the area around the local player (360°, incl. behind)
    if (p === this.player) {
      this.muzzleIllum = this.muzzleIllumMax;
      this.muzzleIllumR = p.weaponSlot === 2 ? 540 : 460;
    }
    // eject shell casing
    const side = p.angle + Math.PI / 2;
    this.particles.push({
      type: 'shell', x: p.x + Math.cos(side) * 10, y: p.y + Math.sin(side) * 10,
      vx: Math.cos(side) * (90 + Math.random() * 70) + Math.cos(p.angle) * 40,
      vy: Math.sin(side) * (90 + Math.random() * 70) + Math.sin(p.angle) * 40,
      life: 1.1, maxLife: 1.1, size: 3, friction: 0.86,
    });
    CS.SFX.shot(w.sound, 0, 1);
    if (p === this.player) this.addTrauma(w.shake * 0.05);
    const keys = p === this.player ? CS.Input.keys : this.remoteInput?.keys;
    const stealth = keys?.ShiftLeft || keys?.ShiftRight;
    this.alertBots(p.x, p.y, stealth ? 260 : 650, 'red');
  }

  meleeAttack(a = this.player) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    p.fireCd = w.interval;
    CS.SFX.knife();
    this.addTrauma(w.shake * 0.05);
    this.swings.push({ x: p.x, y: p.y, angle: p.angle, t: 0.16, max: 0.16 });
    for (const bot of this.bots) {
      if (!bot.alive || bot.team !== 'red') continue;
      const d = Math.hypot(bot.x - p.x, bot.y - p.y);
      if (d > w.range + bot.r || CS.segmentBlocked(p.x,p.y,bot.x,bot.y)) continue;
      const toBot = Math.atan2(bot.y - p.y, bot.x - p.x);
      if (Math.abs(CS.angleDiff(toBot, p.angle)) > w.arc) continue;
      const toPlayer = Math.atan2(p.y - bot.y, p.x - bot.x);
      const backstab = Math.abs(CS.angleDiff(toPlayer, bot.angle)) > 2.1;
      this.damageEntity(bot, backstab ? w.backstab : w.damage, 'blue', p);
    }
  }

  alertBots(x, y, radius, forTeam = null) {
    for (const bot of this.bots) {
      if (!bot.alive || (forTeam && bot.team !== forTeam)) continue;
      if (Math.hypot(bot.x - x, bot.y - y) < radius) {
        bot.lastKnown = { x, y };
        bot.memoryT = Math.max(bot.memoryT, 4);
        if (bot.state === 'patrol') bot.state = 'hunt';
      }
    }
  }

  // ================= GRENADES (cursor area target) =================
  getGrenadeTarget(p = this.player, m = CS.Input.mouse) {
    let tx = m.x, ty = m.y;
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
    const maxRange = 480;
    if (d > maxRange) { tx = p.x + dx / d * maxRange; ty = p.y + dy / d * maxRange; }
    tx = Math.max(40, Math.min(CS.WORLD_W - 40, tx));
    ty = Math.max(40, Math.min(CS.WORLD_H - 40, ty));
    return { x: tx, y: ty };
  }
  beginGrenadeTarget() {
    if (this.state !== 'playing' || !this.player.alive || this.player.grenades <= 0) return;
    this.targeting = true;
  }
  releaseGrenade() {
    if (!this.targeting) return;
    this.targeting = false;
    const p = this.player;
    if (this.state !== 'playing' || !p.alive || p.grenades <= 0) return;
    if (this.netRole === 'guest') {
      const {x,y} = CS.Input.mouse;
      CS.Net.sendInput({kind:'throw', x,y});
      return;
    }
    this.throwGrenade(p, CS.Input.mouse);
  }
  throwGrenade(p, mouse) {
    if (!p?.alive || !p.grenades || this.state !== 'playing') return;
    const t = this.getGrenadeTarget(p, mouse);
    const dist = Math.hypot(t.x - p.x, t.y - p.y);
    p.grenades--;
    this.grenadeList.push({
      ownerId: p.id, sx: p.x, sy: p.y, tx: t.x, ty: t.y, x: p.x, y: p.y, z: 0,
      t: 0, dur: 0.35 + dist / 1400, fuse: 0.85, state: 'fly',
    });
    CS.SFX.throwWhoosh();
    this.updateHUD();
  }
  quickGrenade() { this.beginGrenadeTarget(); this.releaseGrenade(); }

  updateGrenades(dt) {
    for (let i = this.grenadeList.length - 1; i >= 0; i--) {
      const g = this.grenadeList[i];
      if (g.state === 'fly') {
        g.t += dt;
        const k = Math.min(1, g.t / g.dur);
        g.x = g.sx + (g.tx - g.sx) * k;
        g.y = g.sy + (g.ty - g.sy) * k;
        g.z = Math.sin(k * Math.PI) * 60;
        if (k >= 1) { g.state = 'landed'; g.z = 0; }
      } else {
        g.fuse -= dt;
        if (g.fuse <= 0) {
          this.explode(g.tx, g.ty, g.ownerId);
          this.grenadeList.splice(i, 1);
        }
      }
    }
    if (this.targeting && (!this.player.alive || this.player.grenades <= 0)) this.targeting = false;
  }

  explode(x, y, ownerId) {
    const owner = this.player.id === ownerId ? this.player : this.guestActor;
    const R = 95;
    this.blasts.push({ x, y, t: 0.35, max: 0.35 });
    // smoke + sparks
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 130;
      this.particles.push({ type: 'dust', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.6, maxLife: 1.4, size: 6 + Math.random() * 7, friction: 0.92 });
    }
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 220;
      this.particles.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3, maxLife: 0.3, size: 2, friction: 0.88, color: 0xffd970 });
    }
    this.addDecal('scorch', x, y, 5, 1.3, 0.85);
    // AoE damage (no friendly fire)
    for (const bot of this.bots) {
      if (!bot.alive || bot.team !== 'red') continue;
      const d = Math.hypot(bot.x - x, bot.y - y);
      if (d < R && !CS.segmentBlocked(x,y,bot.x,bot.y)) this.damageEntity(bot, 150 * (1 - d / R) + 25, 'blue', owner);
    }
    const p = owner;
    if (p?.alive) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < R && !CS.segmentBlocked(x,y,p.x,p.y)) this.damageEntity(p, 110 * (1 - d / R), 'red', null, null, null, Math.atan2(y - p.y, x - p.x));
    }
    this.addTrauma(0.85);
    CS.SFX.explosion((x - CS.WORLD_W / 2) / (CS.WORLD_W / 2));
    this.alertBots(x, y, 700);
  }

  // Smooth follow with a small velocity/cursor look-ahead; clamped to the map.
  updateCamera(dt, snap = false) {
    const cam = this.camera || (this.cameras && this.cameras.main);
    const p = this.player;
    if (!cam || !p) return;
    const zoom = cam.zoom || 1;
    const viewW = CS.VIEW_W / zoom, viewH = CS.VIEW_H / zoom;
    const body = p.sprite.body;
    const vx = body ? body.velocity.x : 0, vy = body ? body.velocity.y : 0;
    const mouse = CS.Input.mouse;
    const adx = mouse.x - p.x, ady = mouse.y - p.y;
    const aimDistance = Math.hypot(adx, ady) || 1;
    const look = Math.min(80, aimDistance * 0.08);
    let tx = p.x + vx * 0.10 + adx / aimDistance * look;
    let ty = p.y + vy * 0.10 + ady / aimDistance * look;
    if (CS.WORLD_W <= viewW) tx = CS.WORLD_W / 2;
    else tx = Math.max(viewW / 2, Math.min(CS.WORLD_W - viewW / 2, tx));
    if (CS.WORLD_H <= viewH) ty = CS.WORLD_H / 2;
    else ty = Math.max(viewH / 2, Math.min(CS.WORLD_H - viewH / 2, ty));
    const desiredX = tx - viewW / 2, desiredY = ty - viewH / 2;
    const k = snap ? 1 : 1 - Math.exp(-8 * dt);
    cam.setScroll(cam.scrollX + (desiredX - cam.scrollX) * k, cam.scrollY + (desiredY - cam.scrollY) * k);
  }

  // ================= UPDATE =================
  update(time, delta) {
    if (this.state !== 'playing') return;
    const dt = Math.min(delta / 1000, 0.05);
    this.elapsed += dt;
    this.updateCamera(dt);
    if (CS.updateMouseWorld) CS.updateMouseWorld();
    this.applyDayParams();
    if (this.netRole === 'guest') { this.updateGuest(dt); return; }
    const input = CS.Input;

    this.updatePlayer(dt);
    this.updateBots(dt);
    if (this.netRole === 'host' && this.guestActor) this.updateRemoteActor(dt);
    this.updateBullets(dt);
    this.updateGrenades(dt);
    this.updateParticles(dt);
    this.updateMotes(dt);
    if (this.muzzleIllum > 0) this.muzzleIllum = Math.max(0, this.muzzleIllum - dt);
    for (let i = this.impactFlashes.length - 1; i >= 0; i--) {
      const f = this.impactFlashes[i]; f.t -= dt;
      if (f.t <= 0) this.impactFlashes.splice(i, 1);
    }
    this.updateVisuals(dt);
    this.drawOverlay(dt);
    this.updateHUD();

    if (this.netRole === 'host' && CS.Net.guestConnected) {
      this.snapT -= dt;
      if (this.snapT <= 0 || this.state === 'over') { this.snapT = 1 / 30; CS.Net.sendSnapshot(this.makeSnapshot()); }
    }

    input.mouse.justDown = false;
  }

  applyDayParams() {
    const day = CS.Settings.timeOfDay === 'day';
    for (const v of this.visInstances) {
      v.coneHalf = day ? 1.45 : 1.0;
      v.coneRange = day ? 1250 : 900;
      v.nearRadius = day ? 180 : 125;
    }
    this.darkAlpha = day ? Math.min(CS.Settings.darkness, 0.25) : CS.Settings.darkness;
  }

  setTimeOfDay(value) {
    if (value !== 'day' && value !== 'night') return;
    if (this.netRole === 'guest') {
      CS.Net.sendInput({ kind: 'dayNight', timeOfDay: value });
      return;
    }
    CS.Settings.timeOfDay = value;
    this.applyDayParams();
    const select = document.getElementById('set-time');
    if (select) select.value = value;
  }

  toggleDayNight() {
    this.setTimeOfDay(CS.Settings.timeOfDay === 'day' ? 'night' : 'day');
  }

  updatePlayer(dt) {
    const p = this.player, input = CS.Input, w = CS.Weapons[p.weaponSlot];
    p.x = p.sprite.x; p.y = p.sprite.y;

    if (!p.alive) {
      p.respawnT -= dt;
      if (p.respawnT <= 0) this.respawn(p);
      return;
    }
    p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.bloom = Math.max(0, p.bloom - (w.bloomDecay || 0) * dt);

    if (p.reloading) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        const need = w.mag - p.ammo, take = Math.min(need, p.reserve);
        p.ammo += take; p.reserve -= take;
        p.reloading = false;
        CS.SFX.click();
      }
    }

    // movement with inertia
    let ix = 0, iy = 0;
    if (input.keys['KeyW'] || input.keys['ArrowUp']) iy -= 1;
    if (input.keys['KeyS'] || input.keys['ArrowDown']) iy += 1;
    if (input.keys['KeyA'] || input.keys['ArrowLeft']) ix -= 1;
    if (input.keys['KeyD'] || input.keys['ArrowRight']) ix += 1;
    const len = Math.hypot(ix, iy);
    const stealth = input.keys['ShiftLeft'] || input.keys['ShiftRight'];
    const spd = CS.walkSpeed(p, stealth);
    let tvx = 0, tvy = 0;
    if (len > 0) { tvx = ix / len * spd; tvy = iy / len * spd; }
    const k = 1 - Math.exp(-14 * dt);
    p.sprite.setVelocity(
      p.sprite.body.velocity.x + (tvx - p.sprite.body.velocity.x) * k,
      p.sprite.body.velocity.y + (tvy - p.sprite.body.velocity.y) * k
    );

    // footsteps + dust
    const moving = len > 0 && Math.hypot(p.sprite.body.velocity.x, p.sprite.body.velocity.y) > 40;
    if (moving && this.elapsed - p.lastStep > (stealth ? 0.45 : 0.28)) {
      p.lastStep = this.elapsed;
      CS.SFX.footstep(stealth);
      this.particles.push({ type: 'dust', x: p.x, y: p.y + 8, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, life: 0.5, maxLife: 0.5, size: 4, friction: 0.9 });
    }

    // aim: limited turn rate gives the soldier weight (shots still go to the cursor zone)
    const targetAngle = Math.atan2(input.mouse.y - p.y, input.mouse.x - p.x);
    CS.turnActor(p, targetAngle, dt);
    p.sprite.setAlpha(p.invuln > 0 ? .88 + .12*Math.cos(this.elapsed*8) : 1);

    // firing
    const wantFire = input.mouse.justDown || (input.mouse.down && w.auto);
    if (wantFire) this.tryFire();
  }

  nearestEnemy(bot) {
    let best = null, bd = Infinity;
    const consider = a => {
      if (!a.alive) return;
      const d = Math.hypot(a.x - bot.x, a.y - bot.y);
      const reach = (CS.Settings.timeOfDay === 'night' ? 470 : 760) * bot.diff.detect;
      if (d >= reach || d >= bd || CS.segmentBlocked(bot.x,bot.y,a.x,a.y)) return;
      const bearing = Math.atan2(a.y-bot.y,a.x-bot.x);
      if (d > 135 && Math.abs(CS.angleDiff(bearing,bot.angle)) > 1.43) return;
      bd = d; best = a;
    };
    if (bot.team === 'red') {
      consider(this.player);
      for (const b of this.bots) if (b.team === 'blue') consider(b);
    } else {
      for (const b of this.bots) if (b.team === 'red') consider(b);
    }
    return best;
  }

  // ================= MULTIPLAYER (host authoritative) =================
  addHumanAura(a) {
    if (a.aura) return;
    a.aura = this.add.image(a.x, a.y, 'glow').setDepth(24)
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0x9fd8ff).setScale(1.15).setAlpha(0.42);
  }

  onGuestJoined() {
    if (this.netRole !== 'host' || this.guestActor) return;
    const sp = this.pickInitialSpawn('blue', [this.player,...this.bots].map(a => [a.x,a.y]), 2);
    const bot = CS.makeActor(this, { x: sp[0], y: sp[1], team: 'blue', name: 'GUEST', speed: 235, human: true });
    bot.collider = this.physics.add.collider(bot.sprite, this.wallBodies);
    bot.remote = true; bot.grenades = 2; bot.invuln = 2;
    this.addHumanAura(bot);
    if (bot.nameText) bot.nameText.setColor('#d8f3ff');
    bot.dmgMult = 1;
    bot.loadouts = { 1: { ammo: 30, reserve: 120 }, 2: { ammo: 7, reserve: 35 } };
    bot.vis = new CS.Visibility(); bot.vis.rays = 100;
    this.visInstances.push(bot.vis);
    this.bots.push(bot);
    this.guestActor = bot;
    this.remoteInput = null;
  }

  onGuestLeft() {
    if (!this.guestActor) return;
    const b = this.guestActor;
    b.collider.destroy();
    b.sprite.destroy(); b.shadow.destroy();
    if (b.nameText) b.nameText.destroy();
    if (b.aura) b.aura.destroy();
    const vi = this.visInstances.indexOf(b.vis);
    if (vi >= 0) this.visInstances.splice(vi, 1);
    this.bots.splice(this.bots.indexOf(b), 1);
    this.guestActor = null;
    this.remoteInput = null;
  }

  onRemoteInput(data) {
    if (data?.kind === 'pause') { this.togglePause(); return; }
    if (this.state !== 'playing') return;
    if (data?.kind === 'throw' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      this.throwGrenade(this.guestActor, data);
      return;
    }
    const a = this.guestActor;
    if (a && data?.kind === 'slot' && [1,2,3].includes(data.slot)) this.switchWeapon(data.slot,a);
    if (a && data?.kind === 'reload') this.tryReload(a);
    if (a && data?.kind === 'tap' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      this.tryFire(a, this.getAimPoint(a,data));
    }
    if (data && data.kind === 'dayNight') {
      this.setTimeOfDay(data.timeOfDay);
      return;
    }
    if (data?.kind === 'in' && Number.isFinite(data.mouse?.x) && Number.isFinite(data.mouse?.y)) this.remoteInput = data;
  }

  updateRemoteActor(dt) {
    const a = this.guestActor, inp = this.remoteInput;
    a.x = a.sprite.x; a.y = a.sprite.y;
    if (!a.alive) {
      a.respawnT -= dt;
      if (a.respawnT <= 0) this.respawn(a);
      return;
    }
    a.invuln = Math.max(0, a.invuln - dt);
    a.fireCd = Math.max(0, a.fireCd - dt);
    a.bloom = Math.max(0, a.bloom - (CS.Weapons[a.weaponSlot].bloomDecay || 0) * dt);
    if (a.reloading) {
      a.reloadT -= dt;
      if (a.reloadT <= 0) {
        const w = CS.Weapons[a.weaponSlot];
        const need = w.mag - a.ammo, take = Math.min(need, a.reserve);
        a.ammo += take; a.reserve -= take;
        a.reloading = false;
      }
    }
    if (!inp) { a.sprite.setVelocity(0, 0); return; }
    const keys = inp.keys || {};

    const stealth = keys.ShiftLeft || keys.ShiftRight;
    const spd = CS.walkSpeed(a, stealth);
    let dx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    let dy = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    const len = Math.hypot(dx, dy);
    if (len > 0) { dx /= len; dy /= len; }
    a.sprite.setVelocity(dx * spd, dy * spd);
    const m = inp.mouse || { x: a.x + 100, y: a.y };
    CS.turnActor(a, Math.atan2(m.y - a.y, m.x - a.x), dt);
    if (inp.fire && CS.Weapons[a.weaponSlot].auto) this.tryFire(a, this.getAimPoint(a, m));
  }

  makeSnapshot() {
    const actors = [this.player].concat(this.bots).map(a => ({
      id: a.id, team: a.team, name: a.name,
      x: Math.round(a.x), y: Math.round(a.y), angle: Math.round(a.angle * 100) / 100,
      hp: Math.round(a.hp), maxHp: a.maxHp, alive: a.alive, elite: !!a.elite, human: !!a.human,
      weaponSlot: a.weaponSlot, ammo: a.ammo, reserve: a.reserve,
      grenades:a.grenades, reloading:a.reloading, reloadT:a.reloadT, respawnT:a.respawnT,
      kills:a.kills, deaths:a.deaths, spread:a.remote ? this.currentSpread(a) : undefined,
    }));
    return {
      kind: 'snap', state: this.state, map: this.mapId || CS.Settings.map || 'depot', mapMult: this.mapMult || 1,
      timeOfDay: CS.Settings.timeOfDay, darkness: CS.Settings.darkness,
      grenades: this.grenadeList.map(g=>({...g})), blasts: this.blasts.map(b=>({...b})),
      scoreBlue: this.scoreBlue, scoreRed: this.scoreRed,
      me: this.guestActor ? this.guestActor.id : null,
      actors,
      bullets: this.bullets.map(b => ({ x: Math.round(b.x), y: Math.round(b.y), px: Math.round(b.px), py: Math.round(b.py), team: b.team })),
      flashes: this.flashes.map(f => ({ x: Math.round(f.x), y: Math.round(f.y), angle: f.angle, t: f.t, max: f.max, team: f.team })),
    };
  }

  // ---- guest: remote render mode (no local simulation) ----
  updateGuest(dt) {
    const input = CS.Input;
    if (input.mouse.justDown) CS.Net.sendInput({kind:'tap',x:input.mouse.x,y:input.mouse.y});
    this.inputT -= dt;
    if (this.inputT <= 0 && CS.Net.conn && CS.Net.conn.open) {
      this.inputT = 1 / 30;
      const keys = {};
      for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyR']) if (input.keys[k]) keys[k] = true;
      CS.Net.sendInput({ kind: 'in', keys, mouse: { x: input.mouse.x, y: input.mouse.y }, fire: input.mouse.down });
    }
    input.mouse.justDown = false;
    this.applyNetTargets(dt);
    this.updateMotes(dt);
    this.updateVisuals(dt);
    this.drawOverlay(dt);
    this.updateHUD();
  }

  applySnapshot(s) {
    if (this.netRole !== 'guest' || !s || s.kind !== 'snap') return;
    CS.Settings.darkness = s.darkness;
    if (s.timeOfDay === 'day' || s.timeOfDay === 'night') {
      CS.Settings.timeOfDay = s.timeOfDay;
      this.applyDayParams();
      const timeSelect = document.getElementById('set-time');
      if (timeSelect) timeSelect.value = s.timeOfDay;
    }
    // map and size follow the host
    const nextMap = CS.MAPS[s.map] ? s.map : 'depot';
    const nextMult = Object.values(CS.MAP_SCALES).includes(s.mapMult) ? s.mapMult : 1;
    if (nextMap !== this.mapId || nextMult !== this.mapMult) {
      CS.Settings.map = nextMap;
      CS.Settings.mapSize = Object.keys(CS.MAP_SCALES).find(k => CS.MAP_SCALES[k] === nextMult) || 'small';
      const mapSelect = document.getElementById('set-map-choice');
      const sizeSelect = document.getElementById('set-map');
      if (mapSelect) mapSelect.value = nextMap;
      if (sizeSelect) sizeSelect.value = CS.Settings.mapSize;
      CS.pendingMap = nextMap;
      CS.pendingMapMult = nextMult;
      CS.pendingStart = false;
      this.scene.restart();
      return;
    }
    if (this.player.sprite.body) this.player.sprite.body.enable = false;
    this.scoreBlue = s.scoreBlue; this.scoreRed = s.scoreRed;
    const previousState = this.state;
    this.state = s.state;
    if (s.state === 'paused') CS.Input.mouse.down = CS.Input.mouse.justDown = false;
    document.getElementById('pause-screen').classList.toggle('hidden',s.state !== 'paused');
    if (s.state === 'playing') document.getElementById('end-screen').classList.add('hidden');
    this.grenadeList = s.grenades;
    this.blasts = s.blasts;
    const seen = new Set();
    for (const d of s.actors) {
      seen.add(d.id);
      if (d.id === s.me) { this.applyNetActor(this.player, d); continue; }
      let actor = this.bots.find(b => b.netId === d.id);
      if (!actor) {
        actor = CS.makeActor(this, { x: d.x, y: d.y, team: d.team, name: d.name, speed: 150, human: !!d.human });
        actor.sprite.body.enable = false;
        if (d.team === 'blue') {
          actor.vis = new CS.Visibility(); actor.vis.rays = 100;
          this.visInstances.push(actor.vis);
        }
        if (d.elite) {
          actor.elite = true; actor.maxHp = 150;
          if (actor.nameText) actor.nameText.setText('★ ' + actor.name).setColor('#ffd970');
        }
        if (actor.human) {
          this.addHumanAura(actor);
          if (actor.nameText) actor.nameText.setColor('#d8f3ff');
        }
        this.bots.push(actor);
      }
      actor.netId = d.id;
      this.applyNetActor(actor, d);
    }
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i];
      if (!seen.has(b.netId)) {
        b.sprite.destroy(); b.shadow.destroy();
        if (b.nameText) b.nameText.destroy();
        if (b.aura) b.aura.destroy();
        const vi = this.visInstances.indexOf(b.vis);
        if (vi >= 0) this.visInstances.splice(vi, 1);
        this.bots.splice(i, 1);
      }
    }
    if (s.state === 'over' && previousState !== 'over') this.endGame(this.scoreBlue >= this.scoreRed);
    this.bullets = s.bullets.map(b => ({ ...b }));
    this.flashes = s.flashes.map(f => ({ ...f }));
  }

  applyNetActor(a, d) {
    a.netTarget = { x: d.x, y: d.y, angle: d.angle };
    a.hp = d.hp; a.maxHp = d.maxHp;
    if (a.weaponSlot !== d.weaponSlot) a.sprite.setTexture('soldier_' + a.team + '_' + CS.Weapons[d.weaponSlot].id);
    a.grenades=d.grenades; a.netSpread=d.spread; a.respawnT=d.respawnT;
    a.kills=d.kills; a.deaths=d.deaths; a.reloading=d.reloading; a.reloadT=d.reloadT;
    a.weaponSlot = d.weaponSlot; a.ammo = d.ammo; a.reserve = d.reserve;
    if (d.alive && !a.alive) {
      a.alive = true;
      a.sprite.setVisible(true); a.shadow.setVisible(true);
      if (a.sprite.body) a.sprite.body.enable = false;
    } else if (!d.alive && a.alive) {
      a.alive = false;
      a.sprite.setVisible(false); a.shadow.setVisible(false);
      if (a.nameText) a.nameText.setVisible(false);
    }
  }

  applyNetTargets(dt) {
    const k = 1 - Math.exp(-18 * dt);
    const lerpActor = a => {
      if (!a.netTarget) return;
      a.sprite.x += (a.netTarget.x - a.sprite.x) * k;
      a.sprite.y += (a.netTarget.y - a.sprite.y) * k;
      a.sprite.rotation += CS.angleDiff(a.netTarget.angle, a.sprite.rotation) * k;
      a.angle = a.sprite.rotation;
      a.x = a.sprite.x; a.y = a.sprite.y;
    };
    lerpActor(this.player);
    for (const b of this.bots) lerpActor(b);
  }

  onHostLeft() {
    this.state = 'over';
    this.physics.pause();
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('end-title').textContent = 'CONNECTION LOST';
    document.getElementById('end-title').style.color = 'var(--red)';
    document.getElementById('end-stats').innerHTML = 'Host closed the room.';
    document.getElementById('end-screen').classList.remove('hidden');
  }

  updateBots(dt) {
    for (const bot of this.bots) if (!bot.remote) this.updateBot(bot, dt);
    // gentle separation
    for (let i = 0; i < this.bots.length; i++) {
      for (let j = i + 1; j < this.bots.length; j++) {
        const a = this.bots[i], b = this.bots[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 30) {
          const push = (30 - d) / 2;
          const nx = dx / d * push, ny = dy / d * push;
          if (!CS.collidesWall(a.x - nx, a.y - ny, a.r)) { a.sprite.x -= nx; a.sprite.y -= ny; }
          if (!CS.collidesWall(b.x + nx, b.y + ny, b.r)) { b.sprite.x += nx; b.sprite.y += ny; }
        }
      }
    }
  }

  choosePatrolTarget(bot, reserved = []) {
    const occupied = reserved.slice();
    for (const actor of [this.player, ...this.bots]) {
      if (actor && actor !== bot && actor.alive) occupied.push([actor.x, actor.y]);
    }
    const targets = this.bots
      .filter(b => b !== bot && b.patrolTarget)
      .map(b => [b.patrolTarget.x, b.patrolTarget.y]);
    const points = CS.Spawns.concat(CS.DEPLOYMENT_ANCHORS.map(([x, y]) => [x * CS.WORLD_W, y * CS.WORLD_H]));
    const validPoints = points.filter(sp => !CS.collidesWall(sp[0], sp[1], 13));
    const available = validPoints.filter(sp => {
      const [x, y] = sp;
      if (reserved.some(p => Math.hypot(p[0] - x, p[1] - y) < 1)) return false;
      return !targets.some(p => Math.hypot(p[0] - x, p[1] - y) < 40);
    });
    const candidates = available.filter(sp => {
      const [x, y] = sp;
      if (Math.hypot(x - bot.x, y - bot.y) < 80) return false;
      return !occupied.some(p => Math.hypot(p[0] - x, p[1] - y) < 80);
    });
    const pool = candidates.length ? candidates : available.length ? available : validPoints;
    const sp = pool[Math.floor(Math.random() * pool.length)] || [bot.x, bot.y];
    return { x: sp[0], y: sp[1] };
  }

  navigationDirection(bot, target, dt) {
    const dx = target.x - bot.x, dy = target.y - bot.y;
    const td = Math.hypot(dx, dy) || 1;
    const direct = { x: dx / td, y: dy / td };
    bot.flowT -= dt;
    const rx = direct.y * 15, ry = -direct.x * 15;
    if ([-1,0,1].every(k => !CS.segmentBlocked(bot.x+k*rx, bot.y+k*ry, target.x+k*rx, target.y+k*ry))) return direct;
    if (bot.flowT <= 0) {
      bot.flow.compute(target.x, target.y);
      bot.flowT = 0.4;
    }
    return bot.flow.direction(bot.x, bot.y) || direct;
  }

  updateBot(bot, dt) {
    bot.x = bot.sprite.x; bot.y = bot.sprite.y;
    if (!bot.alive) {
      bot.respawnT -= dt;
      if (bot.respawnT <= 0) this.respawn(bot);
      return;
    }
    bot.invuln = Math.max(0, bot.invuln - dt);
    bot.fireCd = Math.max(0, bot.fireCd - dt);
    if (bot.botReloadT > 0) {
      bot.botReloadT -= dt;
      if (bot.botReloadT <= 0) bot.botMag = CS.BOT_RIFLE.mag;
    }

    const diff = bot.diff || CS.DIFFICULTY.normal;
    bot.targetT -= dt;
    if (bot.targetT <= 0 || (bot.target && !bot.target.alive)) {
      bot.target = this.nearestEnemy(bot);
      bot.targetT = 0.15;
      bot.flowT = 0;
    }
    const t = bot.target;
    const distT = t ? Math.hypot(t.x - bot.x, t.y - bot.y) : 9999;
    const los = !!(t && t.alive && distT < (CS.Settings.timeOfDay === 'night' ? 470 : 760) * diff.detect && !CS.segmentBlocked(bot.x, bot.y, t.x, t.y));

    if (los) {
      bot.memoryT = 5;
      bot.lastKnown = { x: t.x, y: t.y };
      if (bot.state !== 'attack') {
        bot.state = 'attack';
        bot.reactionT = (0.25 + Math.random() * 0.35) * diff.reaction;
      }
    } else {
      bot.memoryT -= dt;
      if (bot.state === 'attack' && bot.memoryT <= 0) bot.state = 'hunt';
    }

    let tvx = 0, tvy = 0;
    let desiredAngle = bot.angle;
    if (bot.state === 'attack' && los) {
      // ---- combat: face target with error, strafe, keep range, burst fire ----
      // smooth aim with target leading
      const R = CS.BOT_RIFLE;
      const leadT = distT / R.bulletSpeed * 0.6;
      const desired = Math.atan2(t.y + t.sprite.body.velocity.y * leadT - bot.y, t.x + t.sprite.body.velocity.x * leadT - bot.x)
        + Math.sin(this.elapsed * 3 + bot.phase) * 0.07 * (1 - bot.accuracy * 0.5)
        + (Math.random() - 0.5) * 0.05 * (1 - bot.accuracy);
      desiredAngle = desired;
      bot.strafeT -= dt;
      if (bot.strafeT <= 0) { bot.strafeDir *= -1; bot.strafeT = 0.7 + Math.random() * 0.8; }
      const perp = bot.angle + Math.PI / 2 * bot.strafeDir;
      let radial = 0;
      if (bot.suppressedT > 0) { bot.suppressedT -= dt; radial = -1; } // retreat under fire
      else if (distT < 190 || (bot.hp < 40 && distT < 300)) radial = -1;
      else if (distT > 430) radial = 1;
      let dx = Math.cos(perp) * 0.85 + Math.cos(bot.angle) * radial;
      let dy = Math.sin(perp) * 0.85 + Math.sin(bot.angle) * radial;
      if (CS.collidesWall(bot.x + dx*36, bot.y + dy*36, 16)) {
        bot.strafeDir *= -1;
        dx = -Math.cos(perp); dy = -Math.sin(perp);
      }
      const dl = Math.hypot(dx, dy) || 1;
      tvx = dx / dl * bot.speed * 0.75; tvy = dy / dl * bot.speed * 0.75;

      bot.reactionT -= dt; bot.burstPauseT -= dt;
      if (Math.abs(CS.angleDiff(desired,bot.angle)) < .26 && bot.reactionT <= 0 && bot.burstPauseT <= 0 && bot.botReloadT <= 0) {
        if (bot.botMag <= 0) bot.botReloadT = CS.BOT_RIFLE.reloadTime;
        else if (bot.fireCd <= 0) {
          this.botFire(bot, distT);
          bot.burstLeft--;
          if (bot.burstLeft <= 0) { bot.burstPauseT = (0.5 + Math.random() * 0.7) * diff.burst; bot.burstLeft = 3 + Math.floor(Math.random() * 4); }
        }
      }
    } else {
      // ---- navigation ----
      const target = bot.memoryT > 0 ? bot.lastKnown : null;
      if (!target) { bot.lastKnown = null; bot.state = 'patrol'; }

      let dx = 0, dy = 0;
      if (target) {
        const td = Math.hypot(target.x - bot.x, target.y - bot.y);
        if (td < 40) { bot.lastKnown = null; bot.scanning = 1 + Math.random(); bot.scanBase = bot.angle; }
        else {
          const dir = this.navigationDirection(bot, target, dt);
          dx = dir.x; dy = dir.y;
        }
      } else {
        if (bot.scanning > 0) {
          // idle scan: sweep gaze, hold position
          bot.scanning -= dt;
          desiredAngle = bot.scanBase + Math.sin(this.elapsed * 2 + bot.phase) * 0.7;
        } else {
          bot.patrolT -= dt;
          if (!bot.patrolTarget || bot.patrolT <= 0) {
            bot.patrolTarget = this.choosePatrolTarget(bot);
            bot.patrolT = bot.patrolDuration || 5;
          }
          const td = Math.hypot(bot.patrolTarget.x - bot.x, bot.patrolTarget.y - bot.y);
          if (td < 40) {
            bot.patrolTarget = null;
            bot.scanning = 1.5 + Math.random() * 2;
            bot.scanBase = bot.angle;
          } else {
            const dir = this.navigationDirection(bot, bot.patrolTarget, dt);
            dx = dir.x; dy = dir.y;
          }
        }
      }
      if (dx || dy) {
        desiredAngle = Math.atan2(dy, dx);
        tvx = dx * bot.speed * 0.8; tvy = dy * bot.speed * 0.8;
        // stuck detection -> sidestep
        const spd = Math.hypot(bot.sprite.body.velocity.x, bot.sprite.body.velocity.y);
        if (spd < 12) {
          bot.stuckT += dt;
          if (bot.stuckT > 0.5) {
            bot.strafeDir *= -1;
            const px = -dy * bot.strafeDir, py = dx * bot.strafeDir;
            tvx = px * bot.speed; tvy = py * bot.speed;
            bot.patrolTarget = null; bot.stuckT = 0;
          }
        } else bot.stuckT = 0;
      }
    }

    const k = 1 - Math.exp(-10 * dt);
    bot.sprite.setVelocity(
      bot.sprite.body.velocity.x + (tvx - bot.sprite.body.velocity.x) * k,
      bot.sprite.body.velocity.y + (tvy - bot.sprite.body.velocity.y) * k
    );
    CS.turnActor(bot, desiredAngle, dt);
    bot.sprite.setAlpha(bot.invuln > 0 && Math.sin(this.elapsed * 18) > 0 ? 0.45 : 1);
  }

  botFire(bot, distT) {
    const R = CS.BOT_RIFLE, t = bot.target;
    const tSpeed = t ? Math.hypot(t.sprite.body.velocity.x, t.sprite.body.velocity.y) : 0;
    const spread = R.spreadBase + (1 - bot.accuracy) * 0.14 + Math.min(1, tSpeed / 235) * 0.05 + distT / 720 * 0.03 + (bot.suppressedT > 0 ? 0.06 : 0);
    const angle = bot.angle + (Math.random() * 2 - 1) * spread;
    const {x:mx,y:my} = this.muzzlePoint(bot, R);
    this.bullets.push({
      x: mx, y: my, px: mx, py: my,
      vx: Math.cos(angle) * R.bulletSpeed, vy: Math.sin(angle) * R.bulletSpeed,
      team: bot.team, damage: R.damage * (bot.dmgMult || 1), life: 1.1, owner: bot,
    });
    bot.botMag--; bot.fireCd = R.interval;
    this.flashes.push({ x: mx, y: my, angle: bot.angle, t: 0.07, max: 0.07, team: bot.team });
    for (let i = 0; i < 2; i++) {
      this.particles.push({ type: 'dust', x: mx, y: my, vx: Math.cos(bot.angle) * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, vy: Math.sin(bot.angle) * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, life: 0.35, maxLife: 0.35, size: 3 + Math.random() * 3, friction: 0.9 });
    }
    const pan = (bot.x - CS.WORLD_W / 2) / (CS.WORLD_W / 2);
    CS.SFX.shot('bot', pan, Math.max(0.12, 0.8 - distT / 1000));
    const dp = Math.hypot(bot.x - this.player.x, bot.y - this.player.y);
    if (dp < 350) this.addTrauma(0.05 * (1 - dp / 350));
    this.alertBots(bot.x, bot.y, 500, bot.team === 'red' ? 'blue' : 'red');
  }

  // ================= BULLETS =================
  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.px = b.x; b.py = b.y;
      const travel = b.maxDist == null ? dt : Math.min(dt, (b.maxDist - b.traveled) / Math.hypot(b.vx,b.vy));
      b.x += b.vx * travel; b.y += b.vy * travel; b.life -= dt;
      if (b.maxDist != null) b.traveled = travel < dt ? b.maxDist : b.traveled + Math.hypot(b.x - b.px, b.y - b.py);
      let bestT = 2, hitEntity = null;

      for (const w of CS.Walls) {
        const t = CS.segRect(b.px, b.py, b.x, b.y, w);
        if (t >= 0 && t < bestT) bestT = t;
      }
      if (b.team === 'blue') {
        for (const bot of this.bots) {
          if (!bot.alive || bot.team !== 'red') continue;
          const t = CS.segCircle(b.px, b.py, b.x, b.y, bot.x, bot.y, bot.r + 3);
          if (t >= 0 && t < bestT) { bestT = t; hitEntity = bot; }
        }
      } else {
        if (this.player.alive) {
          const t = CS.segCircle(b.px, b.py, b.x, b.y, this.player.x, this.player.y, this.player.r + 3);
          if (t >= 0 && t < bestT) { bestT = t; hitEntity = this.player; }
        }
        for (const bot of this.bots) {
          if (!bot.alive || bot.team !== 'blue') continue;
          const t = CS.segCircle(b.px, b.py, b.x, b.y, bot.x, bot.y, bot.r + 3);
          if (t >= 0 && t < bestT) { bestT = t; hitEntity = bot; }
        }
      }

      if (bestT <= 1) {
        const hx = b.px + (b.x - b.px) * bestT, hy = b.py + (b.y - b.py) * bestT;
        if (hitEntity) {
          const hitAngle = hitEntity === this.player ? Math.atan2(-b.vy, -b.vx) : null;
          let dmg = b.damage;
          if (b.aimX != null) {
            // accuracy: full damage at the cursor point, falls off toward the zone edge
            const off = Math.hypot(hitEntity.x - b.aimX, hitEntity.y - b.aimY);
            const acc = Math.max(0.3, Math.min(1, 1 - off / (b.disp + hitEntity.r + 26)));
            dmg = b.damage * acc;
          }
          this.damageEntity(hitEntity, dmg, b.team, b.owner || null, hx, hy, hitAngle, Math.atan2(b.vy, b.vx));
          this.impactFlashes.push({ x: hx, y: hy, t: 0.07, max: 0.07, r: 30 });
        } else {
          this.addDecal('bullethole', hx, hy, 20, 0.8 + Math.random() * 0.4, 0.9);
          this.impactFlashes.push({ x: hx, y: hy, t: 0.09, max: 0.09, r: 42 });
          for (let k = 0; k < 3; k++) {
            this.particles.push({ type: 'spark', x: hx, y: hy, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220, life: 0.18, maxLife: 0.18, size: 1.6, friction: 0.85, color: 0xffd970 });
          }
        }
        this.bullets.splice(i, 1);
      } else if (b.maxDist != null && b.traveled >= b.maxDist) {
        // round ends at the aim point: small fizzle, never flies beyond the cursor
        for (let k = 0; k < 2; k++) {
          this.particles.push({ type: 'spark', x: b.x, y: b.y, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90, life: 0.12, maxLife: 0.12, size: 1.3, friction: 0.85, color: 0x9fd8ff });
        }
        this.bullets.splice(i, 1);
      } else if (b.life <= 0 || b.x < 0 || b.x > CS.WORLD_W || b.y < 0 || b.y > CS.WORLD_H) {
        this.bullets.splice(i, 1);
      }
    }
  }

  // ================= DAMAGE =================
  damageEntity(e, dmg, attackerTeam, attacker, hx, hy, hitAngle, sprayAngle) {
    if (!e.alive || e.invuln > 0 || this.state !== 'playing') return;
    e.hp -= dmg;
    if (e !== this.player) e.suppressedT = 1.2;
    const hx2 = hx != null ? hx : e.x, hy2 = hy != null ? hy : e.y;
    const baseAngle = sprayAngle != null ? sprayAngle : Math.random() * Math.PI * 2;
    for (let i = 0; i < 7; i++) {
      const a = baseAngle + (Math.random() - 0.5) * 1.7;
      const sp = 60 + Math.random() * 200, L = 0.25 + Math.random() * 0.25;
      this.particles.push({ type: 'blood', x: hx2, y: hy2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: L, maxLife: L, size: 2 + Math.random() * 1.5, friction: 0.86, color: 0xb02020, stain: true });
    }
    if (e === this.player) {
      CS.SFX.hurt();
      this.addTrauma(0.35);
      this.vignetteFlash = 1;
      this.damageIndicators.push({ x: e.x, y: e.y, t: 0.7, max: 0.7, angle: hitAngle != null ? hitAngle : Math.random() * Math.PI * 2 });
    } else if (attacker === this.player) {
      this.hitmarkerT = 0.12;
      CS.SFX.hitmarker();
    }
    if (e.hp <= 0) this.killEntity(e, attacker, sprayAngle);
  }

  killEntity(e, attacker, sprayAngle) {
    e.alive = false; e.hp = 0; e.deaths++; e.respawnT = 3;
    e.sprite.setVelocity(0, 0);
    if (e.sprite.body) e.sprite.body.enable = false;
    e.sprite.setVisible(false); e.shadow.setVisible(false);
    if (e.nameText) e.nameText.setVisible(false);
    if (e.aura) e.aura.setVisible(false);
    // blood pool + directional spatter
    this.addDecal('blood' + Math.floor(Math.random() * 3), e.x, e.y, 5, 1.4 + Math.random() * 0.6, 0.9);
    const baseAngle = sprayAngle != null ? sprayAngle : Math.random() * Math.PI * 2;
    for (let i = 0; i < 22; i++) {
      const a = i < 12 ? baseAngle + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 240, L = 0.3 + Math.random() * 0.35;
      this.particles.push({ type: 'blood', x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: L, maxLife: L, size: 2 + Math.random() * 2, friction: 0.86, color: 0xa01818, stain: true });
    }
    for (let i = 0; i < 4; i++) this.stampStain(e.x + (Math.random() - 0.5) * 36, e.y + (Math.random() - 0.5) * 36, 0.5 + Math.random() * 0.5, 0.55);
    // spatter onto nearby walls + drips
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const hit = CS.rayWall(e.x, e.y, a, 70);
      if (hit.wall) {
        this.stampStain(hit.x, hit.y, 0.45, 0.5, true, 1.8);
        if (Math.random() < 0.4) this.particles.push({ type: 'drip', x: hit.x, y: hit.y, vx: 0, vy: 8, life: 2, maxLife: 2, stampT: 0 });
      }
    }
    CS.SFX.death();
    if (e.team === 'red') {
      this.scoreBlue++;
      if (attacker?.human) attacker.kills++;
      this.addFeed('blue', attacker === this.player ? 'YOU' : (attacker ? attacker.name : 'BLUE'), 'red', e.name);
      if (Math.hypot(e.x - this.player.x, e.y - this.player.y) < 450) this.addTrauma(e.elite ? 0.2 : 0.1);
    } else if (e === this.player) {
      this.scoreRed++;
      this.addFeed('red', attacker ? attacker.name : 'HOSTILE', 'blue', 'YOU');
      this.addTrauma(0.5);
      this.vignetteFlash = 1;
    } else {
      // blue bot killed
      this.scoreRed++;
      this.addFeed(attacker && attacker.team === 'red' ? 'red' : 'blue', attacker ? attacker.name : 'HOSTILE', 'blue', e.name);
      if (Math.hypot(e.x - this.player.x, e.y - this.player.y) < 450) this.addTrauma(0.1);
    }
    if (this.scoreBlue >= 10 || this.scoreRed >= 10) this.endGame(this.scoreBlue >= 10);
    this.updateHUD();
  }

  // Spread the initial deployment across opposite diagonals; later respawns stay random.
  pickInitialSpawn(team, used, deploymentIndex = 0) {
    const anchor = CS.DEPLOYMENT_ANCHORS[deploymentIndex % CS.DEPLOYMENT_ANCHORS.length];
    const diagonal = CS.openPointNear(anchor[0] * CS.WORLD_W, anchor[1] * CS.WORLD_H, 16, used);
    if (diagonal) return diagonal;
    const points = (team === 'blue' ? CS.BlueSpawns : CS.RedSpawns)
      .filter(sp => !CS.collidesWall(sp[0], sp[1], 13));
    const available = points.filter(sp => !used.some(p => Math.hypot(p[0] - sp[0], p[1] - sp[1]) < 1));
    const pool = available.length ? available : points;
    let best = pool[0], bestScore = -Infinity;
    for (const sp of pool) {
      const nearest = used.length
        ? Math.min(...used.map(p => Math.hypot(p[0] - sp[0], p[1] - sp[1])))
        : Infinity;
      const score = nearest + Math.random() * 40;
      if (score > bestScore) { bestScore = score; best = sp; }
    }
    return best || (team === 'blue' ? CS.BlueSpawns[0] : CS.RedSpawns[0]) || CS.Spawns[0];
  }

  // random spawn point among spots at a safe distance from living enemies
  pickSpawn(e) {
    const enemies = e.team === 'blue'
      ? this.bots.filter(b => b.team === 'red' && b.alive)
      : [this.player].concat(this.bots.filter(b => b.team === 'blue' && b.alive));
    const spawnPoints = e.team === 'blue' ? CS.BlueSpawns : CS.RedSpawns;
    const valid = spawnPoints.filter(sp => !CS.collidesWall(sp[0], sp[1], e.r));
    const safe = valid.filter(sp => enemies.every(en => Math.hypot(en.x - sp[0], en.y - sp[1]) > 220));
    const pool = safe.length ? safe : valid;
    return pool[Math.floor(Math.random() * pool.length)] || spawnPoints[0] || CS.Spawns[0];
  }

  respawn(e) {
    const sp = this.pickSpawn(e);
    const x = sp[0], y = sp[1];
    if (e !== this.player) {
      e.botMag = CS.BOT_RIFLE.mag; e.botReloadT = 0;
      e.state = 'hunt'; e.memoryT = 0; e.lastKnown = null;
      e.target = null; e.targetT = 0; e.flowT = 0;
      if (e.elite) { e.hp = e.maxHp; }
    }
    e.sprite.setPosition(x, y);
    e.sprite.setVelocity(0, 0);
    if (e.sprite.body) e.sprite.body.enable = true;
    e.x = x; e.y = y;
    e.hp = e.maxHp; e.alive = true; e.invuln = 2;
    if (e !== this.player && !e.remote) {
      e.patrolTarget = this.choosePatrolTarget(e);
      e.patrolT = e.patrolDuration || 5;
      e.scanning = e.initialScan || 0;
      e.scanBase = e.angle;
      e.flowT = 0;
    }
    if (e === this.player || e.remote) {
      e.loadouts = { 1: { ammo: 30, reserve: 120 }, 2: { ammo: 7, reserve: 35 } };
      e.weaponSlot = 1; this.applyLoadout(e);
      e.sprite.setTexture('soldier_blue_m4');
      e.bloom = 0; e.reloading = false; e.grenades = 2;
    }
    e.sprite.setVisible(true); e.shadow.setVisible(true);
    e.sprite.setAlpha(1);
    if (e === this.player) this.updateCamera(0, true);
  }

  // ================= PARTICLES & DECALS =================
  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.type === 'drip') {
        p.vy += 220 * dt; p.y += p.vy * dt; p.life -= dt; p.stampT -= dt;
        if (p.stampT <= 0) { p.stampT = 0.12; this.stampStain(p.x, p.y, 0.16, 0.35, true); }
        const inWall = CS.Walls.some(w => p.x > w.x && p.x < w.x + w.w && p.y > w.y && p.y < w.y + w.h);
        if (!inWall || p.life <= 0) {
          if (!inWall) this.stampStain(p.x, p.y, 0.3, 0.5);
          this.particles.splice(i, 1);
        }
        continue;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const f = Math.pow(p.friction || 0.9, dt * 60);
      p.vx *= f; p.vy *= f;
      p.life -= dt;
      if (p.life <= 0) {
        if (p.type === 'blood' && p.stain) this.stampStain(p.x, p.y, 0.22 + Math.random() * 0.18, 0.45 + Math.random() * 0.25);
        this.particles.splice(i, 1);
      }
    }
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  stampStain(x, y, scale, alpha, forceWall = false, aspect = 1) {
    let depth = 5;
    if (forceWall || CS.Walls.some(w => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h)) depth = 22;
    const img = this.add.image(x, y, 'stain').setDepth(depth)
      .setScale(scale * aspect, scale).setAlpha(alpha).setRotation(Math.random() * Math.PI * 2);
    this.bloodDecals.push(img);
    if (this.bloodDecals.length > 220) { const old = this.bloodDecals.shift(); old.destroy(); }
  }

  updateMotes(dt) {
    for (const m of this.motes) {
      m.x += (m.vx + Math.sin(this.elapsed * 0.7 + m.phase) * 3) * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += CS.WORLD_W; if (m.x > CS.WORLD_W) m.x -= CS.WORLD_W;
      if (m.y < 0) m.y += CS.WORLD_H; if (m.y > CS.WORLD_H) m.y -= CS.WORLD_H;
    }
  }

  addDecal(key, x, y, depth, scale, alpha) {
    const img = this.add.image(x, y, key).setDepth(depth).setScale(scale).setAlpha(alpha).setRotation(Math.random() * Math.PI * 2);
    this.decals.push(img);
    if (this.decals.length > 140) { const old = this.decals.shift(); old.destroy(); }
  }

  // ================= VISUALS =================
  addTrauma(v) { this.trauma = Math.min(1, this.trauma + v); }

  updateVisuals(dt) {
    const p = this.player;
    p.x = p.sprite.x; p.y = p.sprite.y;
    this.vis.compute(p.x, p.y, p.angle, !p.alive, this.elapsed);
    p.shadow.setPosition(p.x+9, p.y+7).setScale(1.25);
    p.shadow.setVisible(p.alive);

    // player aura
    this.playerAura.setPosition(p.x, p.y);
    this.playerAura.setVisible(p.alive);
    this.playerAura.setAlpha(0.15 + 0.04 * Math.sin(this.elapsed * 3));
    this.playerAura.setScale(1.25 + 0.05 * Math.sin(this.elapsed * 2));
    // bot visibility: own vision polygon, muzzle flash, or allied optics
    const flashF = this.muzzleIllum > 0 ? this.muzzleIllum / this.muzzleIllumMax : 0;
    const flashR = this.muzzleIllumR * (0.35 + 0.65 * flashF);
    this.flashPoly = flashF > 0 ? this.vis.computeCircle(p.x, p.y, flashR) : null;
    // pass 1: sync positions + allied optics polygons
    this.allyPolys = [];
    for (const bot of this.bots) {
      bot.x = bot.sprite.x; bot.y = bot.sprite.y;
      if (bot.team === 'blue' && bot.alive && bot.vis) {
        bot.vis.compute(bot.x, bot.y, bot.angle, false, this.elapsed);
        if (bot.vis.polygon.length) this.allyPolys.push(bot.vis.polygon);
      }
    }
    // pass 2: visibility from player polygon, flash, or allied polygons
    for (const bot of this.bots) {
      bot.shadow.setPosition(bot.x+9, bot.y+7).setScale(1.25);
      if (bot.nameText) bot.nameText.setPosition(bot.x, bot.y - 37);
      if (bot.aura) {
        bot.aura.setPosition(bot.x, bot.y);
        bot.aura.setAlpha(0.32 + 0.12 * Math.sin(this.elapsed * 4 + bot.phase));
      }
      const inFlash = this.flashPoly && this.vis.containsIn(this.flashPoly, bot.x, bot.y);
      const seenByAlly = bot.team === 'red' && this.allyPolys.some(poly => this.vis.containsIn(poly, bot.x, bot.y));
      const visible = bot.alive && (bot.team === 'blue' || this.vis.contains(bot.x, bot.y) || inFlash || seenByAlly);
      bot.sprite.setVisible(visible);
      bot.shadow.setVisible(visible);
      if (bot.nameText) bot.nameText.setVisible(visible);
      if (bot.aura) bot.aura.setVisible(visible && bot.alive);
    }

    // hp bars
    const g = this.hpGfx;
    g.clear();
    const drawBar = (e, color) => {
      if (!e.alive) return;
      const w = 34, h = 4, x = e.x - w / 2, y = e.y - e.r - 14;
      g.fillStyle(0x000000, 0.6); g.fillRect(x, y, w, h);
      g.fillStyle(color, 1); g.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), h);
    };
    if (p.alive) drawBar(p, 0x4da6ff);
    for (const bot of this.bots) {
      if (bot.alive && bot.sprite.visible) drawBar(bot, bot.elite ? 0xffd970 : (bot.team === 'red' ? 0xff4d4d : 0x4da6ff));
    }

    // particles + ambient dust motes
    const v = this.vfxGfx;
    v.clear();
    for (const pt of this.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      if (pt.type === 'spark') {
        v.lineStyle(pt.size, pt.color, a);
        v.beginPath(); v.moveTo(pt.x, pt.y); v.lineTo(pt.x - pt.vx * 0.02, pt.y - pt.vy * 0.02); v.strokePath();
      } else if (pt.type === 'shell') {
        v.fillStyle(0xc8a24a, a); v.fillRect(pt.x - 1.5, pt.y - 1, 3, 2);
      } else if (pt.type === 'dust') {
        v.fillStyle(0x8a948a, a * 0.25); v.fillCircle(pt.x, pt.y, pt.size * (2 - a));
      } else { // blood
        v.fillStyle(pt.color, a);
        v.fillCircle(pt.x, pt.y, pt.size);
      }
    }
    for (const m of this.motes) {
      v.fillStyle(0xaab5aa, 0.08 + 0.05 * Math.sin(this.elapsed * 2 + m.phase));
      v.fillCircle(m.x, m.y, m.size);
    }

    // natural trauma-based screen shake (smooth noise, slight rotation)
    this.trauma = Math.max(0, this.trauma - dt * 0.9);
    if (this.trauma > 0.002) {
      const t = this.elapsed, amp = this.trauma * this.trauma * 16;
      const ox = amp * (Math.sin(t * 37) + 0.5 * Math.sin(t * 23 + 1.7)) / 1.5;
      const oy = amp * (Math.sin(t * 41 + 2.1) + 0.5 * Math.sin(t * 29)) / 1.5;
      const rot = amp * 0.05 * Math.sin(t * 33);
      this.ui.stage.style.transform = `translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px) rotate(${rot.toFixed(3)}deg)`;
    } else if (this.ui.stage.style.transform) {
      this.ui.stage.style.transform = '';
      this.trauma = 0;
    }

    // vignette: damage flash + low-hp pulse
    this.vignetteFlash = Math.max(0, this.vignetteFlash - dt * 1.6);
    const lowHp = p.alive && p.hp < 35 ? 0.22 + 0.12 * Math.sin(this.elapsed * 6) : 0;
    this.ui.vignette.style.opacity = Math.max(this.vignetteFlash * 0.8, lowHp).toFixed(2);

    // hitmarker
    this.hitmarkerT = Math.max(0, this.hitmarkerT - dt);


    // KIA note
    if (this.state === 'playing' && !p.alive) {
      this.ui.kia.classList.remove('hidden');
      this.ui.kia.textContent = `KIA // REDEPLOYING IN ${Math.max(0, p.respawnT).toFixed(1)}`;
    } else this.ui.kia.classList.add('hidden');
  }

  // is a world point inside any active vision (player, allies, muzzle flash)?
  pointVisible(x, y) {
    if (this.vis.contains(x, y)) return true;
    if (this.flashPoly && this.vis.containsIn(this.flashPoly, x, y)) return true;
    for (const poly of this.allyPolys) if (this.vis.containsIn(poly, x, y)) return true;
    return false;
  }

  appendPolygon(ctx, pts, ox, oy, scale = 1) {
    if (!pts.length) return;
    ctx.moveTo(ox + (pts[0].x - ox) * scale, oy + (pts[0].y - oy) * scale);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(ox + (pts[i].x - ox) * scale, oy + (pts[i].y - oy) * scale);
    }
    ctx.closePath();
  }

  polygonPath(ctx, pts, ox, oy, scale = 1) {
    ctx.beginPath();
    this.appendPolygon(ctx, pts, ox, oy, scale);
  }

  clipVisible(ctx) {
    const p = this.player;
    ctx.beginPath();
    this.appendPolygon(ctx, this.vis.polygon, p.x, p.y);
    for (const bot of this.bots) {
      if (bot.team === 'blue' && bot.alive && bot.vis) this.appendPolygon(ctx, bot.vis.polygon, bot.x, bot.y);
    }
    if (this.flashPoly) this.appendPolygon(ctx, this.flashPoly, p.x, p.y);
    ctx.clip();
  }

  drawReloadIndicator(ctx) {
    const p = this.player, w = CS.Weapons[p.weaponSlot];
    if (!p.alive || w.melee || !p.reloading) return;
    const progress = Math.max(0, Math.min(1, 1 - p.reloadT / w.reloadTime));
    const x = p.x + 18, y = p.y - 30, width = 36, height = 4;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x - 1, y - 1, width + 2, height + 2);
    ctx.fillStyle = 'rgba(255,220,130,0.95)';
    ctx.fillRect(x, y, width * progress, height);
    ctx.restore();
  }

  drawOverlay(dt) {
    const p = this.player, ctx = this.octx;
    CS.Port.light(this, dt);
    // warm muzzle-light tint while the flash polygon is active
    if (this.flashPoly) {
      ctx.save();
      this.polygonPath(ctx, this.flashPoly, p.x, p.y);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      const f = this.muzzleIllum / this.muzzleIllumMax;
      const wr = this.muzzleIllumR * 0.55;
      const wg = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, wr);
      wg.addColorStop(0, `rgba(255,200,130,${0.16 * f * f})`);
      wg.addColorStop(1, 'rgba(255,200,130,0)');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.arc(p.x, p.y, wr, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.save();
    this.clipVisible(ctx);
    ctx.globalCompositeOperation = 'lighter';
    // bullet tracers (visible even in darkness): glow + core
    for (const b of this.bullets) {
      if (!this.pointVisible(b.x, b.y) && !this.pointVisible(b.px, b.py)) continue;
      const glow = b.team === 'blue' ? '120,180,255' : '255,110,110';
      ctx.strokeStyle = `rgba(${glow},0.22)`; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(b.px, b.py); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = `rgba(${glow},0.95)`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(b.px, b.py); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(b.px, b.py); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // muzzle flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t -= dt;
      if (f.t <= 0) { this.flashes.splice(i, 1); continue; }
      if (!this.pointVisible(f.x, f.y)) continue;
      const a = f.t / f.max;
      const r = 24 + 44 * a;
      const col = f.team === 'blue' ? '160,200,255' : '255,180,140';
      // wide soft glow
      const glow = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, r * 1.8);
      glow.addColorStop(0, `rgba(${col},${0.35 * a})`);
      glow.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(f.x, f.y, r * 1.8, 0, Math.PI * 2); ctx.fill();
      // hot core
      const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, r);
      grad.addColorStop(0, `rgba(255,255,235,${a})`);
      grad.addColorStop(0.35, `rgba(${col},${0.7 * a})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
      // muzzle streak
      ctx.strokeStyle = `rgba(255,240,200,${0.9 * a})`; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(f.angle) * 54 * a, f.y + Math.sin(f.angle) * 54 * a);
      ctx.stroke();
    }
    // bullet impact light flashes
    for (const f of this.impactFlashes) {
      if (!this.pointVisible(f.x, f.y)) continue;
      const a = f.t / f.max;
      const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r);
      g.addColorStop(0, `rgba(255,210,140,${0.6 * a})`);
      g.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    // explosion flashes
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.t -= dt;
      if (b.t <= 0) { this.blasts.splice(i, 1); continue; }
      const a = b.t / b.max;
      const r = 50 + 70 * (1 - a);
      const grad = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, r);
      grad.addColorStop(0, `rgba(255,240,200,${a})`);
      grad.addColorStop(0.35, `rgba(255,160,60,${0.7 * a})`);
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    // knife swings
    for (let i = this.swings.length - 1; i >= 0; i--) {
      const s = this.swings[i];
      s.t -= dt;
      if (s.t <= 0) { this.swings.splice(i, 1); continue; }
      const a = s.t / s.max;
      ctx.strokeStyle = `rgba(230,240,255,${0.7 * a})`; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 44, s.angle - 0.9 + (1 - a) * 0.6, s.angle + 0.9 + (1 - a) * 0.6);
      ctx.stroke();
    }
    // damage direction indicators
    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      const d = this.damageIndicators[i];
      d.t -= dt;
      if (d.t <= 0) { this.damageIndicators.splice(i, 1); continue; }
      const a = d.t / d.max;
      // arc segment pointing toward the attacker
      ctx.strokeStyle = `rgba(255,60,60,${0.85 * a})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 235, d.angle - 0.24, d.angle + 0.24);
      ctx.stroke();
      // chevron at the arc
      const x = d.x + Math.cos(d.angle) * 258, y = d.y + Math.sin(d.angle) * 258;
      ctx.fillStyle = `rgba(255,70,70,${0.95 * a})`;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(d.angle);
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-10, -13); ctx.lineTo(-10, 13); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';

    this.drawReloadIndicator(ctx);

    // grenades in flight / landed (always visible)
    for (const gr of this.grenadeList) {
      // shadow on ground
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(gr.x, gr.y + 3, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
      const blink = gr.state === 'landed' && gr.fuse < 0.3 && Math.sin(gr.fuse * 50) > 0;
      ctx.globalAlpha = blink ? 0.25 : 1;
      ctx.drawImage(this.textures.get('grenade').getSourceImage(), gr.x - 7, gr.y - gr.z - 7);
      ctx.globalAlpha = 1;
      if (blink) {
        ctx.fillStyle = 'rgba(255,60,60,0.9)';
        ctx.beginPath(); ctx.arc(gr.x, gr.y - 4, 2, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (p.alive && this.state === 'playing') CS.Port.aim(this);
  }

  // ================= HUD =================
  updateHUD() {
    const p = this.player, w = CS.Weapons[p.weaponSlot], ui = this.ui;
    ui.hp.textContent = Math.max(0, Math.ceil(p.hp));
    ui.hpFill.style.width = Math.max(0, p.hp) + '%';
    ui.hpFill.style.background = p.hp > 50 ? 'var(--phosphor)' : p.hp > 25 ? 'var(--amber)' : 'var(--red)';
    ui.ammo.textContent = w.melee ? '—' : `${p.ammo} / ${p.reserve}`;
    ui.weaponName.textContent = w.name;
    ui.grenadePips.textContent = '●'.repeat(p.grenades) + '○'.repeat(Math.max(0, 2 - p.grenades));
    ui.grenadeInfo.style.color = p.grenades > 0 ? 'var(--amber)' : 'var(--red)';
    ui.hpStatus.textContent = !p.alive ? 'KIA' : p.hp > 60 ? 'STABLE' : p.hp > 30 ? 'WOUNDED' : 'CRITICAL';
    ui.hpStatus.style.color = !p.alive || p.hp <= 30 ? 'var(--red)' : p.hp <= 60 ? 'var(--amber)' : 'var(--phosphor-dim)';
    // ammo magazine pips
    const pipKey = `${p.weaponSlot}:${p.ammo}`;
    if (pipKey !== this._pipKey) {
      this._pipKey = pipKey;
      ui.ammoPips.innerHTML = '';
      if (!w.melee) {
        for (let i = 0; i < w.mag; i++) {
          const s = document.createElement('span');
          s.className = 'pip' + (i >= p.ammo ? ' spent' : '');
          ui.ammoPips.appendChild(s);
        }
      }
    }
    ui.scoreProgressFill.style.width = (this.scoreBlue * 10) + '%';
    ui.slots.forEach(s => s.classList.toggle('active', +s.dataset.slot === p.weaponSlot));
    ui.scoreBlue.textContent = this.scoreBlue;
    ui.scoreRed.textContent = this.scoreRed;
    ui.bots.textContent = this.bots.filter(b => b.alive && b.team === 'red').length;

  }

  togglePause() {
    if (this.netRole === 'guest') { CS.Net.sendInput({kind:'pause'}); return; }
    if (this.state === 'playing') {
      this.state = 'paused';
      this.physics.pause();
      this.remoteInput = null; this.targeting = false;
      CS.Input.mouse.down = false; CS.Input.mouse.justDown = false;
      document.getElementById('pause-screen').classList.remove('hidden');
      if (this.guestActor) CS.Net.sendSnapshot(this.makeSnapshot());
    } else if (this.state === 'paused') {
      this.physics.resume();
      this.state = 'playing';
      document.getElementById('pause-screen').classList.add('hidden');
    }
  }

  addFeed(c1, n1, c2, n2) {
    const div = document.createElement('div');
    div.innerHTML = `<span class="k-${c1}">${n1}</span> ▸ <span class="k-${c2}">${n2}</span>`;
    this.ui.feed.prepend(div);
    setTimeout(() => div.remove(), 4000);
    while (this.ui.feed.children.length > 5) this.ui.feed.lastChild.remove();
  }
};
