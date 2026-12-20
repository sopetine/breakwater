const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
global.window = global;
global.Phaser = { Scene: class { constructor() {} } };
for (const file of ['js/world.js', 'js/scene.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), 'utf8'));
}

test('pixel-art rendering stays sharp when the canvas is scaled', () => {
  const boot = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  assert.match(boot, /render:\s*\{[^}]*pixelArt:\s*true/s);
  assert.match(boot, /render:\s*\{[^}]*antialias:\s*false/s);
  assert.match(boot, /render:\s*\{[^}]*roundPixels:\s*true/s);
  assert.match(css, /#game-canvas\s*\{[^}]*image-rendering:\s*pixelated/s);
});

test('day/night setting applies explicit lighting and vision parameters', () => {
  const scene = new CS.MainScene();
  const vis = { coneHalf: 1, coneRange: 900, nearRadius: 125 };
  scene.visInstances = [vis];
  const previous = { ...CS.Settings };
  try {
    CS.Settings.darkness = 0.8;
    CS.Settings.timeOfDay = 'night';
    scene.applyDayParams();
    assert.equal(scene.darkAlpha, 0.8);
    assert.equal(vis.coneRange, 900);

    CS.Settings.timeOfDay = 'day';
    scene.applyDayParams();
    assert.ok(scene.darkAlpha <= 0.3, 'daytime must be substantially brighter');
    assert.ok(vis.coneRange > 900, 'daytime should improve visibility');
  } finally {
    Object.assign(CS.Settings, previous);
  }
});

test('multiplayer snapshots carry the day/night mode', () => {
  const scene = new CS.MainScene();
  scene.player = {
    id: 1, team: 'blue', name: 'YOU', x: 0, y: 0, angle: 0,
    hp: 100, maxHp: 100, alive: true, weaponSlot: 1, ammo: 30, reserve: 120,
  };
  scene.bots = [];
  scene.bullets = [];
  scene.flashes = [];
  scene.grenadeList = []; scene.blasts = [];
  scene.mapId = 'quay';
  scene.mapMult = 1;
  scene.scoreBlue = 0;
  scene.scoreRed = 0;
  scene.guestActor = null;
  const previous = CS.Settings.timeOfDay;
  try {
    CS.Settings.timeOfDay = 'day';
    assert.equal(scene.makeSnapshot().timeOfDay, 'day');
  } finally {
    CS.Settings.timeOfDay = previous;
  }
});
