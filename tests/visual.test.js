const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
global.window = global;
global.Phaser = { Scene: class { constructor() {} } };
for (const file of ['js/world.js', 'js/scene.js', 'js/visibility.js', 'js/port.js']) {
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
  const vis = new CS.Visibility();
  scene.visInstances = [vis];
  const previous = { ...CS.Settings };
  try {
    CS.Settings.darkness = 1;
    CS.Settings.timeOfDay = 'night';
    scene.applyDayParams();
    const nightShade = scene.darkAlpha;
    assert.equal(nightShade, 1);
    assert.equal(vis.coneRange, 1150);

    CS.Settings.timeOfDay = 'day';
    scene.applyDayParams();
    assert.ok(scene.darkAlpha >= .60 && scene.darkAlpha < nightShade - .2, 'daytime fog should contrast with visible ground');
    assert.ok(vis.coneRange > 1150, 'daytime should improve visibility');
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

test('crosshair stays upright and projects the shot spread onto both axes', () => {
  const aim = {dispA:30, dispP:51, baseAngle:0};
  assert.deepEqual(CS.Port.gaps(aim,1), {x:10,y:17});
  aim.baseAngle = Math.PI/2;
  assert.deepEqual(CS.Port.gaps(aim,1), {x:17,y:10});
  assert.deepEqual(CS.Port.gaps(aim,.2), {x:20,y:20});
});

test('Cargo Quay starts large with maximum night darkness', () => {
  assert.deepEqual(Object.keys(CS.MAPS), ['quay']);
  assert.equal(CS.Settings.map, 'quay');
  assert.equal(CS.Settings.mapSize, 'large');
  assert.equal(CS.Settings.darkness, 1);
  assert.deepEqual([CS.WORLD_W,CS.WORLD_H], [4480,3040]);
});

test('containers stop both direct sight and flash vision, but allies can see around them', () => {
  CS.setMap('quay', 2);
  const {x,y} = CS.PLAYER_SPAWN;
  const scene = new CS.MainScene();
  scene.vis = new CS.Visibility();
  scene.vis.compute(x,y,0);
  scene.allyPolys = [];
  assert.ok(scene.pointVisible(x+180,y));
  scene.flashPoly = scene.vis.computeCircle(x,y,950);
  assert.ok(!scene.pointVisible(x+800,y));
  const ally = new CS.Visibility();
  scene.allyPolys.push(ally.compute(x+800,y-120,Math.PI/2));
  assert.ok(scene.pointVisible(x+800,y));
});

test('open side and rear sight expand and the rear fades over a longer distance', () => {
  CS.setMap('quay', 2);
  const {x,y} = CS.PLAYER_SPAWN;
  const vis = new CS.Visibility();
  vis.compute(x,y,0);
  assert.ok(vis.contains(x-310,y));
  assert.ok(vis.contains(x,y-390));
  assert.ok(!vis.contains(x-400,y));
  const stops = [];
  let circles;
  vis.falloff({
    createRadialGradient(...args) {
      circles = args;
      return {addColorStop(t, color) { stops.push([t,color]); }};
    }
  });
  const [ix,iy,ir,ox,oy,or] = circles;
  assert.equal(iy,oy);
  const rearFade = (ix-ir) - (ox-or);
  const frontFade = (ox+or) - (ix+ir);
  assert.ok(rearFade > 300 && rearFade > frontFade);
  assert.equal(stops[0][1], 'rgba(0,0,0,1)');
  assert.equal(stops.at(-1)[1], 'rgba(0,0,0,0)');
});
