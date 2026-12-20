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
      const requestedMap = CS.pendingMap || CS.Settings.map || 'quay';
      this.mapId = CS.MAPS[requestedMap] ? requestedMap : 'quay';
      this.mapMult = CS.pendingMapMult || 1;
      CS.Settings.map = this.mapId;
      CS.setMap(this.mapId, this.mapMult);
      CS.pendingMap = null;
      CS.pendingMapMult = null;
      CS.game.scale.resize(CS.VIEW_W, CS.VIEW_H);
      window.dispatchEvent(new Event('resize'));
    } else if (this.mapMult == null) {
      this.mapMult = CS.MAP_SCALES[CS.Settings.mapSize];
      this.mapId = CS.MAPS[CS.Settings.map] ? CS.Settings.map : 'quay';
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
    this.vfxGfx = this.add.graphics().setDepth(50);
    this.decals = [];
    this.bloodDecals = [];
    this._pipKey = null;
    // ---- overlay canvas (FOV darkness, tracers, flashes, grenades) ----
    this.overlay = document.getElementById('fx-overlay');
    this.octx = this.overlay.getContext('2d');
    const fog = document.createElement('canvas');
    fog.width = CS.VIEW_W; fog.height = CS.VIEW_H;
    this.fog = fog.getContext('2d');
    this.overlay.width = CS.VIEW_W; this.overlay.height = CS.VIEW_H;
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
    this.physics.add.collider(this.player.sprite, this.wallBodies);
    this.playerAura = this.add.image(0, 0, 'glow').setDepth(24).setBlendMode(Phaser.BlendModes.ADD);

    this.bots = [];
    this.bullets = [];
    this.particles = [];
    this.flashes = [];
    this.impactFlashes = [];
    this.blasts = [];
    this.grenadeList = [];
    this.damageIndicators = [];
    this.netRole = CS.Net.role || null; this.guestActor = null; this.remoteInput = null;
    this.snapT = 0; this.inputT = 0;
    this.moves = [];
    this.correction = null;
    this.lastAck = 0;
    this.weaponAt = 0;
    this.rtt = 0;
    this.targeting = false;
    this.scoreBlue = 0; this.scoreRed = 0;
    this.trauma = 0;
    this.vignetteFlash = 0;
    this.hitmarkerT = 0;

    // ambient dust motes
    this.motes = [];
    for (let i = 0; i < 180; i++) {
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
    this.damageIndicators.length = 0;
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
    const playerSpawn = [CS.PLAYER_SPAWN.x, CS.PLAYER_SPAWN.y];
    usedSpawns.push(playerSpawn);
    const p = this.player;
    p.sprite.setPosition(playerSpawn[0], playerSpawn[1]);
    p.x = playerSpawn[0]; p.y = playerSpawn[1];
    p.sprite.setVelocity(0, 0);
    if (p.sprite.body) p.sprite.body.enable = CS.Net.role !== 'guest';
    p.hp = 100; p.alive = true; p.kills = 0; p.deaths = 0;
    p.scoping = false; p.focus = 0;
    p.weaponSlot = 1; p.reloading = false; p.fireCd = 0; p.bloom = 0;
    p.invuln = 2; p.respawnT = 0; p.grenades = 2;
    p.loadouts = CS.freshLoadouts();
    this.applyLoadout(p);
    p.team = this.netRole === 'guest' ? 'red' : 'blue';
    p.sprite.setTexture(`soldier_${p.team}_m4`);
    p.sprite.setVisible(true); p.shadow.setVisible(true);

    for (const b of this.bots) {
      if (b.collider) b.collider.destroy();
      b.sprite.destroy(); b.shadow.destroy();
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
    const map = CS.MAPS[CS.Settings.map] ? CS.Settings.map : 'quay';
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
    if (this.netRole === 'guest' && CS.Net.pendingSnapshot) {
      this.applySnapshot(CS.Net.pendingSnapshot);
      CS.Net.pendingSnapshot = null;
    }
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
    a.ammo = a.loadouts[a.weaponSlot].ammo;
    a.reserve = a.loadouts[a.weaponSlot].reserve;
  }
  stashLoadout(a) {
    a.loadouts[a.weaponSlot] = { ammo: a.ammo, reserve: a.reserve };
  }
  switchWeapon(slot, a = this.player) {
    if (this.state !== 'playing') return;
    const p = a;
    if (!p.alive || !CS.Weapons[slot] || slot === p.weaponSlot) return;
    this.endScope(p);
    if (this.netRole === 'guest') {
      CS.Net.sendInput({kind:'slot',slot});
      this.weaponAt = performance.now();
    }
    p.bloom = 0;
    this.stashLoadout(p);
    p.weaponSlot = slot;
    p.reloading = false;
    p.fireCd = Math.max(p.fireCd, 0.25);
    this.applyLoadout(p);
    p.sprite.setTexture(`soldier_${p.team}_${CS.Weapons[slot].id}`);
    CS.SFX.click();
    this.updateHUD();
  }
  tryReload(a = this.player) {
    if (this.state !== 'playing') return;
    const p = a, w = CS.Weapons[p.weaponSlot];
    if (!p.alive || p.reloading || p.ammo >= w.mag || p.reserve <= 0) return;
    this.endScope(p);
    if (this.netRole === 'guest') {
      CS.Net.sendInput({kind:'reload'});
      this.weaponAt = performance.now();
    }
    p.reloading = true; p.reloadT = w.reloadTime;
    CS.SFX.reload();
  }

  finishReload(a) {
    const take = Math.min(CS.Weapons[a.weaponSlot].mag-a.ammo,a.reserve);
    a.ammo += take; a.reserve -= take; a.reloading = false;
  }

  beginScope(a = this.player) {
    if (this.state !== 'playing' || !a.alive || a.weaponSlot !== 3 || a.reloading || a.scoping) return;
    if (!a.ammo) { this.tryReload(a); return; }
    a.scoping = true;
    a.focus = 0;
    if (this.netRole === 'guest') CS.Net.sendInput({kind:'scope'});
  }

  updateFocus(a,dt) {
    if (a.scoping) a.focus = Math.min(1,a.focus + dt / CS.Weapons[3].focusTime);
  }

  endScope(a = this.player, fire = false, mouse = CS.Input.mouse) {
    if (!a?.scoping) return;
    fire = fire && a.weaponSlot === 3 && a.alive && this.state === 'playing';
    if (this.netRole === 'guest') CS.Net.sendInput({kind:'release',fire,x:mouse.x,y:mouse.y});
    if (fire) this.tryFire(a,this.getAimPoint(a,mouse));
    a.scoping = false;
    a.focus = 0;
  }

  currentSpread(a = this.player) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    const spd = Math.hypot(p.sprite.body.velocity.x, p.sprite.body.velocity.y);
    const moveRatio = Math.min(1, spd / p.speed);
    const base = p.scoping ? .001 + (w.spreadBase-.001)*(1-p.focus)**2 : w.spreadBase;
    return base + p.bloom + moveRatio * w.spreadMove;
  }

  // point under the cursor, capped at weapon range + elliptical dispersion radii
  getAimPoint(a = this.player, m = CS.Input.mouse) {
    const p = a, w = CS.Weapons[p.weaponSlot];
    const baseAngle = Math.atan2(m.y - p.y, m.x - p.x);
    const aimDist = Math.max(30, Math.min(Math.hypot(m.x - p.x, m.y - p.y), w.range || 900));
    const dispA = Math.tan(this.currentSpread(a)) * aimDist + (p.scoping ? 6 - 5*p.focus : 6); // along the shot line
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
    if (p.ammo <= 0) { this.tryReload(p); CS.SFX.click(); return; }
    const {x:mx, y:my} = this.muzzlePoint(p, w);
    // fire at the cursor zone: bullet stops at the aim point, scatter = accuracy
    const aim = aimOverride || this.getAimPoint(p);
    // elliptical dispersion: tighter along the shot line, wider sideways
    const ca = Math.cos(aim.baseAngle), sn = Math.sin(aim.baseAngle);
    for (let i=0; i<(w.pellets || 1); i++) {
      const offA = CS.scatter() * aim.dispA, offP = CS.scatter() * aim.dispP;
      const ix = aim.tx + ca * offA - sn * offP, iy = aim.ty + sn * offA + ca * offP;
      const bdx = ix - mx, bdy = iy - my;
      const blen = Math.hypot(bdx, bdy) || 1;
      this.bullets.push({
        x: mx, y: my, px: mx, py: my,
        vx: bdx / blen * w.bulletSpeed, vy: bdy / blen * w.bulletSpeed,
        weapon: w.id, team: p.team, damage: w.damage, life: 1.6, owner: p,
        maxDist: blen, traveled: 0,
        aimX: aim.tx, aimY: aim.ty, disp: aim.disp,
      });
    }
    p.ammo--; p.fireCd = w.interval;
    p.bloom = Math.min(w.bloomMax, p.bloom + w.bloomPerShot);
    p.kick = .15;
    this.flashes.push({ x: mx, y: my, angle: aim.baseAngle, t: .11, max: .11, team: p.team, weapon:w.id, local:this.netRole === 'guest', remote:p.remote });
    for (let i = 0; i < 3; i++) {
      this.particles.push({ type: 'smoke', x: mx, y: my, vx: Math.cos(p.angle) * (40 + Math.random() * 60) + (Math.random() - 0.5) * 30, vy: Math.sin(p.angle) * (40 + Math.random() * 60) + (Math.random() - 0.5) * 30, life: 0.4, maxLife: 0.4, size: 3 + Math.random() * 4, friction: 0.9 });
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
    if (this.netRole === 'guest') { this.weaponAt = performance.now(); return; }
    const keys = p === this.player ? CS.Input.keys : this.remoteInput?.keys;
    const stealth = keys?.ShiftLeft || keys?.ShiftRight;
    this.alertBots(p.x, p.y, stealth ? 260 : 650, p.team === 'blue' ? 'red' : 'blue');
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
    if (this.state !== 'playing' || !this.player.alive || this.player.scoping || this.player.grenades <= 0) return;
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
      this.throwAt = performance.now();
    }
    this.throwGrenade(p, CS.Input.mouse);
  }
  throwGrenade(p, mouse) {
    if (!p?.alive || !p.grenades || this.state !== 'playing') return;
    const t = this.getGrenadeTarget(p, mouse);
    const dist = Math.hypot(t.x - p.x, t.y - p.y);
    p.grenades--;
    this.grenadeList.push({
      ownerId: p.id, local:this.netRole === 'guest', sx: p.x, sy: p.y, tx: t.x, ty: t.y, x: p.x, y: p.y, z: 0,
      t: 0, dur: 0.35 + dist / 1400, fuse: 0.85, state: 'fly',
    });
    CS.SFX.throwWhoosh();
    this.updateHUD();
  }
  quickGrenade() { this.beginGrenadeTarget(); this.releaseGrenade(); }

  updateGrenades(dt) {
    for (let i = this.grenadeList.length - 1; i >= 0; i--) {
      const g = this.grenadeList[i];
      if (this.netRole === 'guest' && !g.local) continue;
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
          if (!g.local) this.explode(g.tx, g.ty, g.ownerId);
          this.grenadeList.splice(i, 1);
        }
      }
    }
    if (this.targeting && (!this.player.alive || this.player.grenades <= 0)) this.targeting = false;
  }

  explode(x, y, ownerId) {
    const owner = this.player.id === ownerId ? this.player :
      this.guestActor?.id === ownerId ? this.guestActor : null;
    const team = ownerId === this.player.id ? 'blue' : 'red';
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
    // Only the thrower takes friendly blast damage.
    for (const actor of [this.player,...this.bots]) {
      if (!actor.alive || (actor.team === team && actor !== owner)) continue;
      const d = Math.hypot(actor.x - x, actor.y - y);
      if (d >= R || CS.segmentBlocked(x,y,actor.x,actor.y)) continue;
      const damage = actor === owner ? 110 * (1 - d/R) : 150 * (1 - d/R) + 25;
      this.damageEntity(actor,damage,team,actor === owner ? null : owner,x,y,
        actor === this.player ? Math.atan2(y-actor.y,x-actor.x) : null);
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
    if (this.state !== 'playing' && this.state !== 'syncing') return;
    const dt = Math.min(delta / 1000, 0.05);
    this.elapsed += dt;
    this.updateCamera(dt);
    if (CS.updateMouseWorld && !document.hidden) CS.updateMouseWorld();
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
    for (let i = this.impactFlashes.length - 1; i >= 0; i--) {
      const f = this.impactFlashes[i]; f.t -= dt;
      if (f.t <= 0) this.impactFlashes.splice(i, 1);
    }
    this.updateVisuals(dt);
    this.drawOverlay(dt);
    this.updateHUD();

    if (this.netRole === 'host' && CS.Net.guestConnected) {
      this.snapT -= dt;
      if (this.snapT <= 0 || this.state === 'over') { this.snapT = Math.max(0,this.snapT+1/30); CS.Net.sendSnapshot(this.makeSnapshot()); }
    }

    input.mouse.justDown = false;
  }

  applyDayParams() {
    const day = CS.Settings.timeOfDay === 'day';
    for (const v of this.visInstances) {
      v.coneRange = day ? 1450 : 1150;
      v.nearRadius = day ? 90 : 70;
    }
    this.darkAlpha = day ? 0.68 : 0.76 + 0.24 * CS.Settings.darkness;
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

  movement(a, keys) {
    const stealth = keys.ShiftLeft || keys.ShiftRight;
    const dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const speed = CS.walkSpeed(a,stealth) / (Math.hypot(dx,dy) || 1);
    return {vx:dx*speed,vy:dy*speed,stealth};
  }

  updatePlayer(dt) {
    const p = this.player, input = CS.Input, w = CS.Weapons[p.weaponSlot];
    p.x = p.sprite.x; p.y = p.sprite.y;

    if (!p.alive) {
      p.respawnT -= dt;
      if (p.respawnT <= 0 && this.netRole !== 'guest') this.respawn(p);
      return;
    }
    p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.bloom = Math.max(0, p.bloom - (w.bloomDecay || 0) * dt);

    if (p.reloading) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        this.finishReload(p);
        CS.SFX.click();
      }
    }

    const {vx,vy,stealth} = this.movement(p,input.keys);
    if (this.netRole === 'guest') {
      // Match the host's remote actor, whose velocity changes immediately.
      p.sprite.setVelocity(vx,vy);
      this.predictMovement(vx,vy,dt,performance.now());
    } else {
      const k = 1 - Math.exp(-14 * dt);
      const v = p.sprite.body.velocity;
      p.sprite.setVelocity(v.x + (vx-v.x)*k, v.y + (vy-v.y)*k);
    }

    // footsteps + dust
    const moving = (vx || vy) && Math.hypot(p.sprite.body.velocity.x, p.sprite.body.velocity.y) > 40;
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
    this.updateFocus(p,dt);
    const wantFire = !w.focusTime && (input.mouse.justDown || (input.mouse.down && w.auto));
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
  onGuestJoined() {
    if (this.netRole !== 'host' || this.guestActor) return;
    const sp = this.pickInitialSpawn('red', [this.player,...this.bots].map(a => [a.x,a.y]), 3);
    const bot = CS.makeActor(this, { x: sp[0], y: sp[1], team: 'red', name: 'GUEST', speed: 235, human: true });
    bot.collider = this.physics.add.collider(bot.sprite, this.wallBodies);
    bot.remote = true; bot.grenades = 2; bot.invuln = 2;
    bot.loadouts = CS.freshLoadouts();
    this.bots.push(bot);
    this.guestActor = bot;
    this.remoteInput = null;
  }

  onGuestLeft() {
    if (!this.guestActor) return;
    const b = this.guestActor;
    b.collider.destroy();
    b.sprite.destroy(); b.shadow.destroy();
    b.alive = false;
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
    if (a && data?.kind === 'scope') this.beginScope(a);
    if (a && data?.kind === 'release' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      this.endScope(a,data.fire === true,data);
    }
    if (a && a.weaponSlot !== 3 && data?.kind === 'tap' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      this.tryFire(a, this.getAimPoint(a,data));
    }
    if (data && data.kind === 'dayNight') {
      this.setTimeOfDay(data.timeOfDay);
      return;
    }
    if (data?.kind === 'in' && Number.isFinite(data.mouse?.x) && Number.isFinite(data.mouse?.y)) {
      this.remoteInput = data;
      this.remoteInputAt = performance.now();
    }
  }

  updateRemoteActor(dt) {
    if (this.remoteInput && performance.now()-this.remoteInputAt > 500) {
      this.remoteInput = null;
      this.endScope(this.guestActor);
    }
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
        this.finishReload(a);
      }
    }
    this.updateFocus(a,dt);
    if (!inp) { a.sprite.setVelocity(0, 0); return; }
    const keys = inp.keys || {};

    const {vx,vy} = this.movement(a,keys);
    a.sprite.setVelocity(vx,vy);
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
      kills:a.kills, deaths:a.deaths, kick:a.kick, fireCd:a.fireCd, botReloadT:a.botReloadT,
    }));
    return {
      kind: 'snap', state: this.state, map: this.mapId || CS.Settings.map || 'quay', mapMult: this.mapMult || 1,
      timeOfDay: CS.Settings.timeOfDay, darkness: CS.Settings.darkness,
      grenades: this.grenadeList.map(g=>({...g})), blasts: this.blasts.map(b=>({...b})),
      scoreBlue: this.scoreBlue, scoreRed: this.scoreRed,
      ack:this.remoteInput?.at || 0,
      hits:this.guestActor?.hits || 0,
      me: this.guestActor ? this.guestActor.id : null,
      actors,
      bullets: this.bullets.filter(b => !b.owner?.remote).map(b => ({ x: Math.round(b.x), y: Math.round(b.y), px: Math.round(b.px), py: Math.round(b.py), team: b.team, weapon:b.weapon })),
      impacts: this.impactFlashes,
      flashes: this.flashes.filter(f => !f.remote).map(f => ({ x: Math.round(f.x), y: Math.round(f.y), angle: f.angle, t: f.t, max: f.max, team: f.team, weapon:f.weapon })),
    };
  }

  // Guest physics is disabled. Keep both prediction and replay on the
  // walkable side of cover, allowing a free axis to slide along a wall.
  moveGuest(pos,dx,dy) {
    const r = this.player.r;
    if (!CS.collidesWall(pos.x+dx,pos.y,r)) pos.x += dx;
    if (!CS.collidesWall(pos.x,pos.y+dy,r)) pos.y += dy;
  }

  predictMovement(vx,vy,dt,at) {
    const p = this.player, c = this.correction;
    if (c) {
      const k = 1 - Math.exp(-16*dt);
      this.moveGuest(p,c.x*k,c.y*k);
      c.x *= 1-k; c.y *= 1-k;
    }
    const dx = vx*dt, dy = vy*dt;
    this.moves.push({at,dx,dy});
    if (this.moves.length > 240) this.moves.shift();
    this.moveGuest(p,dx,dy);
    p.sprite.setPosition(p.x,p.y);
  }

  reconcileMovement(state,ack) {
    const p = this.player, target = {x:state.x,y:state.y};
    this.moves = this.moves.filter(m=>m.at>=ack);
    for (const m of this.moves) this.moveGuest(target,m.dx,m.dy);
    const x = target.x-p.x, y = target.y-p.y;
    if (Math.hypot(x,y)>48 || CS.collidesWall(p.x,p.y,p.r)) {
      p.x=target.x; p.y=target.y;
      p.sprite.setPosition(p.x,p.y);
      this.correction = null;
    } else this.correction = {x,y};
  }

  updateGuest(dt) {
    const {keys,mouse} = CS.Input;
    const at = performance.now();
    // A socket can stay open while one direction of the match is frozen.
    if (at-this.confirmedAt > 1000 && this.state !== 'syncing') {
      this.state = 'syncing';
      this.targeting = false;
      this.player.sprite.setVelocity(0,0);
      this.applyNetActor(this.player,this.player.netTarget);
      this.bullets = this.bullets.filter(b=>b.owner !== this.player);
      this.flashes = this.flashes.filter(f=>!f.local);
      this.grenadeList = this.grenadeList.filter(g=>!g.local);
      this.inputT = 0;
      CS.Net.showRoom();
    }
    if (this.state === 'syncing') {
      mouse.down = mouse.justDown = false;
      this.inputT -= dt;
      if (this.inputT <= 0) {
        this.inputT = .1;
        CS.Net.sendInput({kind:'in',at,keys:{},mouse:{x:mouse.x,y:mouse.y},fire:false});
      }
      this.updateVisuals(dt);
      this.drawOverlay(dt);
      this.updateHUD();
      return;
    }
    if (mouse.justDown) CS.Net.sendInput({kind:'tap',x:mouse.x,y:mouse.y});
    this.updatePlayer(dt);
    const held = {};
    for (const k of ['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']) {
      if (keys[k]) held[k] = true;
    }
    const controls = Object.keys(held).join() + mouse.down;
    this.inputT -= dt;
    const controlsChanged = controls !== this.lastControls;
    if (this.inputT <= 0 || controlsChanged) {
      this.lastControls = controls;
      this.inputT = controlsChanged ? 1/30 : Math.max(0,this.inputT+1/30);
      CS.Net.sendInput({kind:'in',at,keys:held,mouse:{x:mouse.x,y:mouse.y},fire:mouse.down});
    }
    mouse.justDown = false;
    this.applyNetTargets(dt);
    this.updateGrenades(dt);
    this.updateBullets(dt);
    this.updateParticles(dt);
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
    if (this.player.sprite.body) this.player.sprite.body.enable = false;
    this.scoreBlue = s.scoreBlue; this.scoreRed = s.scoreRed;
    const previousState = this.state;
    this.state = s.state;
    const now = performance.now();
    const ack = s.ack || 0;
    // Older hosts send positions without timestamps. A zero timestamp from
    // a current host means it has not received a fresh control packet yet.
    const fresh = s.ack == null || ack > this.lastAck || this.player.netId !== s.me || previousState === 'paused';
    if (fresh) this.confirmedAt = now;
    if (previousState === 'syncing') {
      if (!fresh && s.state === 'playing') this.state = 'syncing';
      else { this.inputT = 0; this.lastControls = null; CS.Net.showRoom(); }
    }
    if (s.state === 'paused') {
      CS.Input.mouse.down = CS.Input.mouse.justDown = false;
      this.player.scoping = false; this.player.focus = 0;
    }
    document.getElementById('pause-screen').classList.toggle('hidden',s.state !== 'paused');
    if (s.state === 'playing') document.getElementById('end-screen').classList.add('hidden');
    this.grenadeList = this.grenadeList.filter(g=>g.local).concat(s.grenades.filter(g=>g.ownerId !== s.me));
    this.blasts = s.blasts;
    if (ack > this.lastAck) {
      const sample = Math.max(0,now-ack);
      this.rtt = this.rtt ? .85*this.rtt + .15*sample : sample;
      if (!this.pingAt || performance.now()-this.pingAt > 1000) {
        this.pingAt = performance.now();
        CS.Net.showRoom();
      }
    }
    const seen = new Set();
    for (const d of s.actors) {
      seen.add(d.id);
      if (d.id === s.me) {
        if (this.player.netId === s.me) {
          if (s.hits > this.player.hits) { this.hitmarkerT = .12; CS.SFX.hitmarker(); }
          if (d.hp < this.player.hp) { this.vignetteFlash = 1; CS.SFX.hurt(); }
        }
        this.player.hits = s.hits || 0;
        // On very slow links follow the host instead of replaying seconds of movement.
        this.applyNetActor(this.player,d,now-ack > 1000 ? 0 : ack);
        continue;
      }
      let actor = this.bots.find(b => b.netId === d.id);
      if (!actor) {
        actor = CS.makeActor(this, { x: d.x, y: d.y, team: d.team, name: d.name, speed: 150, human: !!d.human });
        actor.sprite.body.enable = false;
        if (d.team === this.player.team) {
          actor.vis = new CS.Visibility(); actor.vis.rays = 100;
          this.visInstances.push(actor.vis);
        }
        if (d.elite) {
          actor.elite = true; actor.maxHp = 150;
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
        const vi = this.visInstances.indexOf(b.vis);
        if (vi >= 0) this.visInstances.splice(vi, 1);
        this.bots.splice(i, 1);
      }
    }
    if (s.state === 'over' && previousState !== 'over') this.endGame(this.scoreRed > this.scoreBlue);
    this.lastAck = ack;
    this.bullets = this.bullets.filter(b=>b.owner === this.player).concat(s.bullets);
    this.impactFlashes = s.impacts || [];
    this.flashes = this.flashes.filter(f=>f.local).concat(s.flashes);
  }

  applyNetActor(a, d, ack=0) {
    const local = a === this.player;
    const reset = !a.netTarget || (d.alive && !a.alive) || a.netId !== d.id;
    // Never pan from the opposing spawn or across cover on respawn.
    if (reset || (local && (!d.alive || this.state !== 'playing'))) {
      a.netId = d.id;
      a.x = d.x; a.y = d.y; a.angle = d.angle;
      a.sprite.setPosition(d.x,d.y).setRotation(d.angle);
      if (local) {
        this.moves = [];
        this.correction = null;
        this.weaponAt = this.throwAt = 0;
        if (reset) {
          this.bullets = []; this.flashes = [];
          this.grenadeList = this.grenadeList.filter(g=>!g.local);
          a.loadouts = CS.freshLoadouts();
        }
        a.scoping = false; a.focus = 0; a.bloom = 0;
        this.updateCamera(0,true);
      }
    } else if (local && !ack) {
      a.x = d.x; a.y = d.y;
      a.sprite.setPosition(d.x,d.y);
      this.moves = []; this.correction = null;
      this.weaponAt = this.throwAt = 0;
    } else if (local && ack > this.lastAck) this.reconcileMovement(d,ack);
    a.netTarget = d;
    a.hp = d.hp; a.maxHp = d.maxHp;
    if (!local || !this.throwAt || ack > this.throwAt) a.grenades=d.grenades;
    a.respawnT=d.respawnT;
    a.kills=d.kills; a.deaths=d.deaths;
    // A snapshot sent before a local trigger or swap must not undo it.
    if (!local || !this.weaponAt || ack > this.weaponAt) {
      const age = local && ack ? Math.max(0,(performance.now()-ack)/1000) : 0;
      if (!local) { a.kick=d.kick; a.botReloadT=d.botReloadT; }
      a.fireCd = Math.max(0,d.fireCd-age);
      if (!d.alive || d.reloading || d.weaponSlot !== 3) { a.scoping=false; a.focus=0; }
      if (a.weaponSlot !== d.weaponSlot) a.sprite.setTexture('soldier_' + a.team + '_' + CS.Weapons[d.weaponSlot].id);
      a.weaponSlot=d.weaponSlot; a.ammo=d.ammo; a.reserve=d.reserve;
      a.reloading=d.reloading; a.reloadT=d.reloadT-age;
      if (local && a.reloading && a.reloadT <= 0) this.finishReload(a);
    }
    if (d.alive && !a.alive) {
      a.alive = true;
      const visible = a.team === this.player.team;
      a.sprite.setVisible(visible); a.shadow.setVisible(visible);
      if (a.sprite.body) a.sprite.body.enable = false;
    } else if (!d.alive && a.alive) {
      a.alive = false;
      a.sprite.setVisible(false); a.shadow.setVisible(false);
    }
  }

  applyNetTargets(dt) {
    const k = 1 - Math.exp(-30 * dt);
    const lerpActor = a => {
      if (!a.netTarget) return;
      a.sprite.x += (a.netTarget.x - a.sprite.x) * k;
      a.sprite.y += (a.netTarget.y - a.sprite.y) * k;
      a.sprite.rotation += CS.angleDiff(a.netTarget.angle, a.sprite.rotation) * k;
      a.angle = a.sprite.rotation;
      a.x = a.sprite.x; a.y = a.sprite.y;
    };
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
    const points = this.mapId === 'dust' ? CS.Spawns : CS.Spawns.concat(CS.DEPLOYMENT_ANCHORS.map(([x, y]) => [x * CS.WORLD_W, y * CS.WORLD_H]));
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
        + Math.sin(this.elapsed * 9 + bot.phase) * .025 * (1 - bot.accuracy);
      desiredAngle = desired;
      bot.strafeT -= dt;
      if (bot.strafeT <= 0) { bot.strafeDir *= -1; bot.strafeT = 0.7 + Math.random() * 0.8; }
      const fx = Math.cos(desired), fy = Math.sin(desired);
      let radial = 0;
      if (bot.suppressedT > 0) { bot.suppressedT -= dt; radial = -1; } // retreat under fire
      else if (distT < 190 || (bot.hp < 40 && distT < 300)) radial = -1;
      else if (distT > 430) radial = 1;
      // Check the opposite step before changing sides in tight cover.
      let side = .85 * bot.strafeDir;
      const blocked = k => CS.collidesWall(bot.x + (fx*radial - fy*k)*36,
        bot.y + (fy*radial + fx*k)*36, 16);
      if (blocked(side)) {
        if (!blocked(-side)) {
          side *= -1;
          bot.strafeDir *= -1;
          bot.strafeT = .7;
        } else {
          side = 0;
          if (blocked(0)) radial = 0;
        }
      }
      const dx = fx*radial - fy*side, dy = fy*radial + fx*side;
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
        const goal = target || bot.patrolTarget;
        const distance = Math.hypot(goal.x - bot.x, goal.y - bot.y);
        const facing = Math.max(0, Math.cos(desiredAngle - bot.angle));
        const pace = bot.speed * .8 * facing * Math.min(1, (distance - 25) / 65);
        tvx = dx * pace; tvy = dy * pace;
        // stuck detection -> sidestep
        const spd = Math.hypot(bot.sprite.body.velocity.x, bot.sprite.body.velocity.y);
        if (spd < 12 && facing > .6) {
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

    // Limit acceleration even on a complete strafe reversal. Ease into the final heading.
    const v = bot.sprite.body.velocity;
    const ax = tvx - v.x, ay = tvy - v.y;
    const k = Math.min(1, bot.speed * 5 * dt / (Math.hypot(ax,ay) || 1));
    bot.sprite.setVelocity(v.x + ax*k, v.y + ay*k);
    const turn = Math.abs(CS.angleDiff(desiredAngle, bot.angle));
    CS.turnActor(bot, desiredAngle, dt, Math.min(los ? 8 : 5.5, turn * 13));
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
    bot.kick = .15;
    this.flashes.push({ x: mx, y: my, angle: bot.angle, t: 0.07, max: 0.07, team: bot.team });
    for (let i = 0; i < 2; i++) {
      this.particles.push({ type: 'smoke', x: mx, y: my, vx: Math.cos(bot.angle) * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, vy: Math.sin(bot.angle) * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, life: 0.35, maxLife: 0.35, size: 3 + Math.random() * 3, friction: 0.9 });
    }
    const pan = (bot.x - CS.WORLD_W / 2) / (CS.WORLD_W / 2);
    CS.SFX.shot('bot', pan, Math.max(0.12, 0.8 - distT / 1000));
    const dp = Math.hypot(bot.x - this.player.x, bot.y - this.player.y);
    if (dp < 350) this.addTrauma(0.05 * (1 - dp / 350));
    this.alertBots(bot.x, bot.y, 500, bot.team === 'red' ? 'blue' : 'red');
  }

  // ================= BULLETS =================
  updateBullets(dt) {
    const actors = [this.player,...this.bots];
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (this.netRole === 'guest' && b.owner !== this.player) continue;
      b.px = b.x; b.py = b.y;
      const travel = b.maxDist == null ? dt : Math.min(dt, (b.maxDist - b.traveled) / Math.hypot(b.vx,b.vy));
      b.x += b.vx * travel; b.y += b.vy * travel; b.life -= dt;
      if (b.maxDist != null) b.traveled = travel < dt ? b.maxDist : b.traveled + Math.hypot(b.x - b.px, b.y - b.py);
      let bestT = 2, hitEntity = null;

      for (const w of CS.Walls) {
        const t = CS.segRect(b.px, b.py, b.x, b.y, w);
        if (t >= 0 && t < bestT) bestT = t;
      }
      for (const actor of actors) {
        if (!actor.alive || actor.team === b.team) continue;
        const t = CS.segCircle(b.px,b.py,b.x,b.y,actor.x,actor.y,actor.r + 3);
        if (t >= 0 && t < bestT) { bestT = t; hitEntity = actor; }
      }

      if (bestT <= 1) {
        // Guest tracers are cosmetic. Only a host snapshot confirms an impact.
        if (this.netRole === 'guest') { this.bullets.splice(i,1); continue; }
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
        // Dust where a missed round ends at the cursor.
        for (let k = 0; k < 2; k++) {
          this.particles.push({ type: 'dust', x: b.x, y: b.y, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90, life: 0.12, maxLife: 0.12, size: 3, friction: 0.85 });
        }
        this.bullets.splice(i, 1);
      } else if (b.life <= 0 || b.x < 0 || b.x > CS.WORLD_W || b.y < 0 || b.y > CS.WORLD_H) {
        this.bullets.splice(i, 1);
      } else {
        // Render a fixed exposure independent of frame rate. Collision uses
        // the entire segment above and resets px/py at the next tick.
        const exposure = Math.min(.016,b.traveled == null ? dt : b.traveled/Math.hypot(b.vx,b.vy));
        b.px = b.x - b.vx*exposure; b.py = b.y - b.vy*exposure;
      }
    }
  }

  // ================= DAMAGE =================
  damageEntity(e, dmg, attackerTeam, attacker, hx, hy, hitAngle, sprayAngle) {
    if (!e.alive || e.invuln > 0 || this.state !== 'playing') return;
    if (attacker?.remote) attacker.hits = (attacker.hits || 0) + 1;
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
    e.scoping = false; e.focus = 0;
    e.alive = false; e.hp = 0; e.deaths++; e.respawnT = 3;
    e.sprite.setVelocity(0, 0);
    if (e.sprite.body) e.sprite.body.enable = false;
    e.sprite.setVisible(false); e.shadow.setVisible(false);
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
    if (attacker?.human && attacker.team !== e.team) attacker.kills++;
    if (e.team === 'red') {
      this.scoreBlue++;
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

  // Cargo uses diagonal anchors. Dust has dedicated deployment points.
  pickInitialSpawn(team, used, deploymentIndex = 0) {
    const anchor = CS.DEPLOYMENT_ANCHORS[deploymentIndex % CS.DEPLOYMENT_ANCHORS.length];
    const diagonal = this.mapId !== 'dust' && CS.openPointNear(anchor[0] * CS.WORLD_W, anchor[1] * CS.WORLD_H, 16, used);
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
    e.fireCd = 0; e.kick = 0;
    if (e !== this.player && !e.remote) {
      e.patrolTarget = this.choosePatrolTarget(e);
      e.patrolT = e.patrolDuration || 5;
      e.scanning = e.initialScan || 0;
      e.scanBase = e.angle;
      e.flowT = 0;
    }
    if (e === this.player || e.remote) {
      e.loadouts = CS.freshLoadouts();
      e.weaponSlot = 1; this.applyLoadout(e);
      e.sprite.setTexture(`soldier_${e.team}_m4`);
      e.bloom = 0; e.reloading = false; e.grenades = 2;
    }
    e.sprite.setVisible(e.team === this.player.team); e.shadow.setVisible(e.team === this.player.team);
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
      m.y += (m.vy + Math.sin(m.phase+this.elapsed*.44)*5) * dt;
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
    this.vis.compute(p.x, p.y, p.angle, !p.alive);
    p.shadow.setPosition(p.x+9, p.y+7).setScale(1.25);
    p.shadow.setVisible(p.alive);

    // player aura
    this.playerAura.setPosition(p.x, p.y);
    this.playerAura.setVisible(p.alive);
    this.playerAura.setAlpha(0.15 + 0.04 * Math.sin(this.elapsed * 3));
    this.playerAura.setScale(1.25 + 0.05 * Math.sin(this.elapsed * 2));
    if (p.alive) CS.Sprites.stepActor(p,dt,this.elapsed);
    // Sync walking poses even when only a limb is visible.
    this.allyPolys = [];
    for (const bot of this.bots) {
      bot.x = bot.sprite.x; bot.y = bot.sprite.y;
      if (!p.scoping && bot.team === p.team && bot.alive && bot.vis) {
        bot.vis.compute(bot.x, bot.y, bot.angle);
        if (bot.vis.polygon.length) this.allyPolys.push(bot.vis.polygon);
      }
      if (bot.alive) CS.Sprites.stepActor(bot,dt,this.elapsed);
      if (bot.team !== p.team) continue;
      bot.shadow.setPosition(bot.x+9, bot.y+7).setScale(1.25);
    }

    // particles + ambient dust motes
    const v = this.vfxGfx;
    v.clear();
    for (const pt of this.particles) {
      if (!this.pointVisible(pt.x, pt.y)) continue;
      const a = Math.max(0, pt.life / pt.maxLife);
      if (pt.type === 'spark') {
        v.lineStyle(pt.size, pt.color, a);
        v.beginPath(); v.moveTo(pt.x, pt.y); v.lineTo(pt.x - pt.vx * 0.02, pt.y - pt.vy * 0.02); v.strokePath();
      } else if (pt.type === 'shell') {
        const dx=Math.cos(pt.life*31)*2, dy=Math.sin(pt.life*31)*2;
        v.lineStyle(1.7,0xffcc71,a);
        v.lineBetween(pt.x-dx,pt.y-dy,pt.x+dx,pt.y+dy);
      } else if (pt.type === 'smoke') {
        v.fillStyle(0xbab8ae,.19*a);
        v.fillCircle(pt.x,pt.y,pt.size*(1+2.6*(1-a)));
      } else if (pt.type === 'dust') {
        v.fillStyle(0x8a948a, a * 0.25); v.fillCircle(pt.x, pt.y, pt.size * (2 - a));
      } else { // blood
        v.fillStyle(pt.color, a);
        v.fillCircle(pt.x, pt.y, pt.size);
      }
    }
    for (const m of this.motes) {
      if (Math.abs(m.x-p.x)>930 || Math.abs(m.y-p.y)>640) continue;
      const light = .15 + .09*Math.sin(this.elapsed*1.7 + m.phase);
      v.fillStyle(this.night>.5 ? 0xbddaf8 : 0xffe3ae, light);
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

  // is a world point inside any active vision (player or allies)?
  pointVisible(x, y) {
    if (this.vis.contains(x, y)) return true;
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
    for (const poly of this.allyPolys) this.appendPolygon(ctx,poly,0,0);
    ctx.clip();
  }

  drawIdentifier(ctx,actor,x,y) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px monospace';
    ctx.strokeStyle = '#0b151e';
    ctx.lineWidth = 3;
    const color = actor === this.player ? '#8fffbc' : actor.elite ? '#ffd970' :
      actor.team === 'red' ? '#ff7770' : '#84c9ff';
    ctx.fillStyle = '#101822';
    ctx.fillRect(x-18,y-28,36,6);
    ctx.fillStyle = color;
    ctx.fillRect(x-17,y-27,Math.round(34*actor.hp/actor.maxHp),4);
    if (actor === this.player) {
      ctx.beginPath();
      ctx.moveTo(x-6,y-45); ctx.lineTo(x+6,y-45); ctx.lineTo(x,y-38);
      ctx.closePath(); ctx.stroke(); ctx.fill();
    } else {
      const label = actor.name === 'YOU' ? 'HOST' : (actor.elite ? '★ ' : '') + actor.name;
      ctx.strokeText(label,x,y-33);
      ctx.fillText(label,x,y-33);
    }
    ctx.restore();
  }

  drawReloadIndicator(ctx) {
    const p = this.player, w = CS.Weapons[p.weaponSlot];
    if (!p.alive || !p.reloading) return;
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
    ctx.save();
    this.clipVisible(ctx);
    ctx.globalCompositeOperation = 'lighter';
    CS.Port.gunfire(this,dt);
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

    for (const actor of [p,...this.bots]) {
      if (actor.alive && actor.sprite.visible) this.drawIdentifier(ctx,actor,Math.round(actor.x),Math.round(actor.y));
    }
    this.drawReloadIndicator(ctx);

    // Grenades in flight and on the ground
    for (const gr of this.grenadeList) {
      if (!this.pointVisible(gr.x,gr.y)) continue;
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
    ui.ammo.textContent = `${p.ammo} / ${p.reserve}`;
    ui.weaponName.textContent = p.reloading ? 'Reloading' : !w.auto && p.fireCd>0 ? 'Cycling' :
      p.scoping ? (p.focus < 1 ? 'Focusing' : this.currentSpread()>=.004 ? 'Stop to steady' : 'Release to fire') :
      w.focusTime ? 'Sniper · hold to aim' : w.name;
    ui.grenadePips.textContent = '●'.repeat(p.grenades) + '○'.repeat(Math.max(0, 2 - p.grenades));
    ui.grenadeInfo.style.color = p.grenades > 0 ? 'var(--amber)' : 'var(--red)';
    ui.hpStatus.textContent = !p.alive ? 'KIA' : p.hp > 60 ? 'STABLE' : p.hp > 30 ? 'WOUNDED' : 'CRITICAL';
    ui.hpStatus.style.color = !p.alive || p.hp <= 30 ? 'var(--red)' : p.hp <= 60 ? 'var(--amber)' : 'var(--phosphor-dim)';
    // ammo magazine pips
    const pipKey = `${p.weaponSlot}:${p.ammo}`;
    if (pipKey !== this._pipKey) {
      this._pipKey = pipKey;
      ui.ammoPips.innerHTML = '';
      for (let i = 0; i < w.mag; i++) {
        const s = document.createElement('span');
        s.className = 'pip' + (i >= p.ammo ? ' spent' : '');
        ui.ammoPips.appendChild(s);
      }
    }
    ui.scoreProgressFill.style.width = ((p.team === 'red' ? this.scoreRed : this.scoreBlue) * 10) + '%';
    ui.scoreProgressFill.style.background = 'var(--'+p.team+')';
    ui.slots.forEach(s => s.classList.toggle('active', +s.dataset.slot === p.weaponSlot));
    ui.scoreBlue.textContent = this.scoreBlue;
    ui.scoreRed.textContent = this.scoreRed;
    ui.bots.textContent = this.bots.filter(b => b.alive && b.team !== p.team).length;

  }

  togglePause() {
    if (this.netRole === 'guest') { CS.Net.sendInput({kind:'pause'}); return; }
    if (this.state === 'playing') {
      this.state = 'paused';
      this.physics.pause();
      this.endScope(this.player);
      if (this.guestActor) this.endScope(this.guestActor);
      this.remoteInput = null; this.targeting = false;
      CS.Input.mouse.down = false; CS.Input.mouse.justDown = false;
      document.getElementById('pause-screen').classList.remove('hidden');
      if (this.guestActor) CS.Net.sendSnapshot(this.makeSnapshot());
    } else if (this.state === 'paused') {
      this.physics.resume();
      this.state = 'playing';
      document.getElementById('pause-screen').classList.add('hidden');
      if (this.guestActor) CS.Net.sendSnapshot(this.makeSnapshot());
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
