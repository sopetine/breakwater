/* Breakwater // Entities — weapon definitions and actor factories */
window.CS = window.CS || {};

CS.scatter = (random = Math.random) => (random() + random() + random() - 1.5) / 1.5;
CS.walkSpeed = (a, stealth) => a.speed * (stealth ? .45 : 1) * (a.scoping ? .35 : 1);

CS.Weapons = {
  1: {
    id: 'm4', name: 'M4A1', slot: 1, auto: true,
    damage: 26, interval: 0.095, mag: 30, reserve: 120, reloadTime: 1.7,
    spreadBase: 0.014, spreadMove: 0.055, bloomPerShot: .019, bloomMax: 0.14, bloomDecay: .09,
    bulletSpeed: 2400, muzzle: 25, sound: 'm4', shake: 1.1, range: 900,
  },
  2: {
    id: 'pump', name: 'Pump shotgun', slot: 2, auto: false, pellets: 8,
    damage: 18, interval: .82, mag: 6, reserve: 30, reloadTime: 2.4,
    spreadBase: .086, spreadMove: .042, bloomPerShot: .04, bloomMax: .08, bloomDecay: .14,
    bulletSpeed: 1850, muzzle: 26, sound: 'pump', shake: 3.6, range: 490,
  },
  3: {
    id: 'sniper', name: 'Bolt rifle', slot: 3, auto: false, focusTime: .55,
    damage: 120, interval: 1.35, mag: 5, reserve: 20, reloadTime: 2.8,
    spreadBase: .19, spreadMove: .085, bloomPerShot: .035, bloomMax: .035, bloomDecay: .12,
    bulletSpeed: 3700, muzzle: 30, sound: 'sniper', shake: 4.2, range: 1450,
  },
};

CS.freshLoadouts = () => Object.fromEntries(Object.values(CS.Weapons).map(w =>
  [w.slot,{ammo:w.mag,reserve:w.reserve}]));

CS.BOT_RIFLE = {
  damage: 9, interval: 0.14, mag: 30, reloadTime: 1.8,
  spreadBase: 0.07, bulletSpeed: 2000, muzzle: 25,
};

let nextId = 1;

CS.makeActor = function (scene, opts) {
  const sprite = scene.physics.add.sprite(opts.x, opts.y, `soldier_${opts.team}_m4`);
  sprite.setOrigin(0.5).setDepth(30);
  sprite.body.setCircle(13);
  // setCircle shrinks the body to 26x26 but leaves offset at 0 — recenter it
  const off = (sprite.width - 26) / 2;
  sprite.body.setOffset(off, off);
  sprite.body.setCollideWorldBounds(true);
  const shadow = scene.add.image(opts.x, opts.y, 'shadow').setDepth(25);
  // Keep unmasked enemies off the Phaser canvas, including the first frame.
  if (scene.player && opts.team !== scene.player.team) {
    sprite.setVisible(false);
    shadow.setVisible(false);
  }
  return {
    id: nextId++,
    scene, sprite, shadow,
    x: opts.x, y: opts.y, r: 13,
    team: opts.team, name: opts.name || 'YOU',
    human: !!opts.human,
    hp: 100, maxHp: 100, alive: true,
    angle: opts.angle || 0,
    speed: opts.speed || 230,
    weaponSlot: 1,
    ammo: CS.Weapons[1].mag, reserve: CS.Weapons[1].reserve,
    reloading: false, reloadT: 0,
    fireCd: 0, bloom: 0,
    invuln: 0, respawnT: 0,
    kills: 0, deaths: 0,
    lastStep: 0,
    // bot-only
    state: 'patrol', memoryT: 0, lastKnown: null,
    reactionT: 0, burstLeft: 4, burstPauseT: 0,
    strafeDir: Math.random() < 0.5 ? 1 : -1, strafeT: 0,
    accuracy: opts.accuracy || 0.6,
    patrolTarget: null, patrolT: 0, stuckT: 0,
    botMag: CS.BOT_RIFLE.mag, botReloadT: 0,
    phase: Math.random() * Math.PI * 2,
    aimAngle: opts.angle || 0, suppressedT: 0, scanning: 0, scanBase: 0,
  };
};
