const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
global.window = global;
global.Phaser = { Scene: class { constructor() {} } };
for (const file of ['js/world.js', 'js/entities.js', 'js/sprites.js', 'js/scene.js', 'js/visibility.js', 'js/port.js']) {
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

test('multiplayer snapshots preserve weapon effects without local light polygons', () => {
  const scene = new CS.MainScene();
  scene.player = {
    id: 1, team: 'blue', name: 'YOU', x: 0, y: 0, angle: 0,
    hp: 100, maxHp: 100, alive: true, weaponSlot: 1, ammo: 30, reserve: 120,
  };
  scene.bots = [];
  scene.bullets = [{x:60,y:30,px:40,py:30,weapon:'pump'}];
  scene.flashes = [{x:40,y:30,weapon:'pump',t:.08,max:.11,poly:[{x:40,y:30}]}];
  scene.impactFlashes = [{x:75,y:30,t:.04,max:.07,r:30}];
  scene.grenadeList = []; scene.blasts = [];
  scene.mapId = 'quay';
  scene.mapMult = 1;
  scene.scoreBlue = 0;
  scene.scoreRed = 0;
  scene.guestActor = null;
  const previous = CS.Settings.timeOfDay;
  try {
    CS.Settings.timeOfDay = 'day';
    const snap = scene.makeSnapshot();
    assert.equal(snap.timeOfDay, 'day');
    assert.equal(snap.bullets[0].weapon,'pump');
    assert.equal(snap.flashes[0].weapon,'pump');
    assert.ok(!('poly' in snap.flashes[0]));
    assert.deepEqual(snap.impacts,scene.impactFlashes);
  } finally {
    CS.Settings.timeOfDay = previous;
  }
});

test('aim ellipse follows the shot axes and covers two standard deviations', () => {
  let ellipse;
  const ctx = {
    save(){}, translate(){}, scale(){}, beginPath(){}, fill(){}, stroke(){}, restore(){},
    arc(){}, fillRect(){}, ellipse(...args){ ellipse = args; },
  };
  CS.Input = {pxPerUnit:1};
  const a = {tx:100,ty:100,dispA:30,dispP:51,baseAngle:.72};
  const scene = {octx:ctx,player:{weaponSlot:1},getAimPoint:()=>a,muzzlePoint:()=>({x:90,y:90})};
  CS.Port.aim(scene);
  assert.deepEqual(ellipse.slice(0,5),[0,0,20,34,.72]);
  CS.Input.pxPerUnit = .2;
  CS.Port.aim(scene);
  assert.ok(ellipse[2] >= 6 && ellipse[3] >= 8);
});

test('Dust2 2x2 starts large with maximum night darkness', () => {
  assert.deepEqual(Object.keys(CS.MAPS), ['dust','quay']);
  assert.equal(CS.Settings.map, 'dust');
  assert.equal(CS.Settings.mapSize, 'large');
  assert.equal(CS.Settings.darkness, 1);
  assert.deepEqual([CS.WORLD_W,CS.WORLD_H], [3200,4672]);
});

test('allies can see around cover outside the player’s direct sight', () => {
  CS.setMap('quay', 2);
  const {x,y} = CS.PLAYER_SPAWN;
  const scene = new CS.MainScene();
  scene.vis = new CS.Visibility();
  scene.vis.compute(x,y,0);
  scene.allyPolys = [];
  assert.ok(scene.pointVisible(x+180,y));
  assert.ok(!scene.pointVisible(x-160,y));
  assert.ok(!scene.pointVisible(x+800,y));
  const ally = new CS.Visibility();
  scene.allyPolys.push(ally.compute(x+800,y-120,Math.PI/2));
  assert.ok(scene.pointVisible(x+800,y));
});

test('side sight narrows symmetrically while rear and forward ranges stay fixed', () => {
  CS.setMap('quay', 2);
  const {x,y} = CS.PLAYER_SPAWN;
  const vis = new CS.Visibility();
  const scene = new CS.MainScene();
  scene.visInstances = [vis];
  const previous = CS.Settings.timeOfDay;
  try {
    for (const mode of ['day','night']) {
      CS.Settings.timeOfDay = mode;
      scene.applyDayParams();
      for (const angle of [0, .85, Math.PI, -Math.PI/2]) {
        vis.compute(x,y,angle);
        const sees = d => vis.contains(x+Math.cos(angle)*d,y+Math.sin(angle)*d);
        assert.ok(sees(-25) && !sees(-100) && sees(150));
      }
      vis.compute(x,y,0);
      for (const sign of [-1,1]) {
        assert.ok(vis.contains(x,y+sign*260));
        assert.ok(!vis.contains(x,y+sign*(mode === 'day' ? 390 : 320)));
      }
      assert.equal(vis.offset + vis.radius, mode === 'day' ? 1450 : 1150);
      let circles;
      vis.falloff({
        createRadialGradient(...args) {
          circles = args;
          return {addColorStop(){}};
        }
      });
      const [ix,iy,ir,ox,oy,or] = circles;
      assert.equal(iy,oy);
      assert.equal(or-ox, mode === 'day' ? 90 : 70);
      assert.ok(ir-ix >= 13 && ir-ix <= 24);
      assert.ok(ix+ir < ox+or);
    }
  } finally {
    CS.Settings.timeOfDay = previous;
  }
});

test('bot footsteps follow travel, hold between physics ticks and settle at rest', () => {
  const sprite = {texture:{key:'soldier_blue_m4'},setTexture(key){this.texture.key=key;}};
  const bot = {x:0,y:0,angle:0,phase:0,team:'blue',sprite};
  const tick = () => CS.Sprites.stepActor(bot,1/120,0);
  tick();
  bot.x += 14;
  tick();
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_m4_walk_3');
  bot.y += 7;
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_m4_strafe_2');
  for (let i=0;i<8;i++) tick();
  assert.equal(sprite.texture.key,'soldier_blue_m4');
});

test('changing weapons between physics ticks does not reuse the old gait or pump the new gun', () => {
  const sprite={texture:{key:''},setTexture(key){this.texture.key=key;}};
  const actor={x:0,y:0,angle:0,phase:0,team:'blue',sprite,weaponSlot:1};
  const tick=()=>CS.Sprites.stepActor(actor,1/120,0);
  tick();
  actor.x+=14;
  tick();
  actor.weaponSlot=2;
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_pump');
  actor.fireCd=.245;
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_pump');
  actor.kick=.15;
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_pump_kick');
  actor.kick=0;
  actor.fireCd=.45;
  tick();
  assert.equal(sprite.texture.key,'soldier_blue_pump_rack');
});

test('a weapon can be visible past a corner while the enemy center stays hidden', () => {
  CS.setMap('quay',2);
  const scene = new CS.MainScene();
  scene.vis = new CS.Visibility();
  scene.allyPolys = [];
  const {x,y} = CS.PLAYER_SPAWN;
  scene.vis.compute(x,y,0);
  assert.equal(scene.pointVisible(1440,2562),false);
  assert.equal(scene.pointVisible(1440,2587),true);
});

test('a respawning enemy cannot flash through the mask on a guest screen', () => {
  const scene = new CS.MainScene();
  scene.player = {team:'red'};
  const makeSprite = () => ({setVisible(v){ this.visible = v; },setPosition(){return this;},setRotation(){}});
  for (const team of ['red','blue']) {
    const actor = {team, alive:false, sprite:makeSprite(), shadow:makeSprite()};
    scene.applyNetActor(actor,{alive:true});
    assert.equal(actor.sprite.visible,team === 'red');
    assert.equal(actor.shadow.visible,team === 'red');
  }
});
