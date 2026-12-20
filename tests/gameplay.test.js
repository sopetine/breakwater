const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
global.window = global;
global.Phaser = { Scene: class { constructor() {} } };
for (const file of ['js/world.js', 'js/entities.js', 'js/scene.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), 'utf8'));
}

function killScene() {
  const scene = new CS.MainScene();
  const images = [];
  const decals = [];
  scene.particles = [];
  scene.decals = [];
  scene.bloodDecals = [];
  scene.player = { x: 0, y: 0, team: 'blue', name: 'YOU', kills: 0 };
  scene.scoreBlue = 0;
  scene.scoreRed = 0;
  scene.add = {
    image() {
      const image = {
        setDepth() { return this; }, setAlpha() { return this; },
        setTint() { return this; }, setRotation() { return this; }, destroy() {},
      };
      images.push(image);
      return image;
    },
  };
  scene.addDecal = (...args) => { decals.push(args); };
  scene.stampStain = () => {};
  scene.addFeed = () => {};
  scene.updateHUD = () => {};
  scene.endGame = () => {};
  scene.addTrauma = () => {};
  CS.SFX = { death() {} };
  CS.rayWall = () => ({ wall: null });
  const bot = {
    x: 100, y: 100, team: 'red', name: 'BOT', alive: true, hp: 1,
    deaths: 0, respawnT: 0,
    sprite: {
      visible: true, body: { enable: true }, setVelocity() {},
      setVisible(value) { this.visible = value; }, setAlpha() {},
    },
    shadow: { visible: true, setVisible(value) { this.visible = value; } },
    nameText: null, aura: null,
  };
  return { scene, bot, images, decals };
}

test('killEntity hides the dead actor immediately and leaves only blood', () => {
  const { scene, bot, images, decals } = killScene();
  scene.killEntity(bot, null, 0);
  assert.equal(bot.alive, false);
  assert.equal(bot.sprite.visible, false, 'a dead actor must not look alive');
  assert.equal(bot.shadow.visible, false);
  assert.equal(images.length, 0, 'a corpse image must not remain on the floor');
  assert.equal(decals.length, 1, 'blood decal should be preserved');
  assert.equal(scene.scoreBlue, 1);
});

test('turnActor limits rotation and keeps aimAngle synchronized', () => {
  const rotations = [];
  const actor = {
    angle: 0, aimAngle: 0,
    sprite: { setRotation(angle) { rotations.push(angle); } },
  };
  CS.turnActor(actor, Math.PI / 2, 0.01);
  assert.ok(Math.abs(actor.angle - 0.16) < 1e-9);
  assert.equal(actor.aimAngle, actor.angle);
  assert.deepEqual(rotations, [actor.angle]);
});

test('turnActor completes a half turn gradually', () => {
  const actor = { angle: 0, aimAngle: 0, sprite: { setRotation() {} } };
  CS.turnActor(actor, Math.PI, 0.01);
  assert.ok(actor.angle < Math.PI, 'half turn must not be instant');
  for (let i = 0; i < 19; i++) CS.turnActor(actor, Math.PI, 0.01);
  assert.ok(Math.abs(CS.angleDiff(Math.PI, actor.angle)) < 1e-9);
  assert.equal(actor.aimAngle, actor.angle);
});

test('reload indicator is a compact world-space bar beside the player', () => {
  const scene = new CS.MainScene();
  scene.player = { alive: true, x: 100, y: 200, weaponSlot: 1, reloading: true, reloadT: 0.85, ammo: 10 };
  const rects = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {},
    fillRect(...args) { rects.push(args); },
  };
  scene.drawReloadIndicator(ctx);
  assert.ok(rects.length >= 2, 'reload background and progress should be drawn');
  const [x, y, width] = rects[1];
  assert.ok(x >= 100 && x <= 140 && y < 200 && width <= 40, 'indicator must stay beside the sprite');
});

test('requestStart defers until the scene is ready', () => {
  const previousScene = CS.scene;
  const previousPendingStart = CS.pendingStart;
  let startCalls = 0;
  try {
    CS.scene = null;
    CS.pendingStart = false;
    CS.requestStart();
    assert.equal(CS.pendingStart, true, 'an early start request must be queued');
    assert.equal(startCalls, 0);

    CS.scene = { startGame() { startCalls++; } };
    CS.requestStart();
    assert.equal(startCalls, 1, 'a ready scene should start immediately');
  } finally {
    CS.scene = previousScene;
    CS.pendingStart = previousPendingStart;
  }
});
