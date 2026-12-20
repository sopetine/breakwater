/* Breakwater // Entities — weapon definitions and actor factories */
window.CS = window.CS || {};

CS.scatter = (random = Math.random) => (random() + random() + random() - 1.5) / 1.5;
CS.walkSpeed = (a, stealth) => a.speed * (stealth ? .45 : 1);

CS.Weapons = {
  1: {
    id: 'm4', name: 'M4A1', slot: 1, auto: true,
    damage: 26, interval: 0.095, mag: 30, reserve: 120, reloadTime: 1.7,
    spreadBase: 0.014, spreadMove: 0.055, bloomPerShot: .019, bloomMax: 0.14, bloomDecay: .09,
    bulletSpeed: 2400, muzzle: 25, sound: 'm4', shake: 1.1, range: 900,
  },
  2: {
    id: 'deagle', name: 'Desert Eagle', slot: 2, auto: false,
    damage: 55, interval: 0.26, mag: 7, reserve: 35, reloadTime: 1.9,
    spreadBase: 0.004, spreadMove: 0.035, bloomPerShot: 0.05, bloomMax: 0.2, bloomDecay: .22,
    bulletSpeed: 2600, muzzle: 19, sound: 'deagle', shake: 3.2, range: 1400,
  },
  3: {
    id: 'knife', name: 'Knife', slot: 3, melee: true, auto: true,
    damage: 50, backstab: 100, interval: 0.45, range: 52, arc: 1.1,
    sound: 'knife', shake: 0.6,
  },
};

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
  const nameText = opts.name
    ? scene.add.text(opts.x, opts.y - 30, opts.name, {
        font: 'bold 12px monospace', stroke: '#111b25', strokeThickness: 3,
        color: opts.team === 'red' ? '#ff8080' : '#80bfff',
      }).setOrigin(0.5).setDepth(40)
    : null;
  return {
    id: nextId++,
    scene, sprite, shadow, nameText,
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
