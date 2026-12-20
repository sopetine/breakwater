const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.window = global;
global.Phaser = { Scene: class {} };
for (const file of ['world','entities','visibility','scene']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..','js',file+'.js'),'utf8'));
}

test('cover blocks both peripheral vision and target selection', () => {
  CS.setMap('quay');
  const vis = new CS.Visibility();
  vis.compute(150,250,0);
  assert.ok(vis.contains(210,250));
  assert.ok(!vis.contains(515,250));
  const s = new CS.MainScene();
  const actor = {x:150,y:250,team:'blue',angle:0,diff:CS.DIFFICULTY.normal};
  const hidden = {x:515,y:250,team:'red',alive:true};
  const seen = {x:225,y:535,team:'red',alive:true};
  s.bots = [hidden];
  assert.equal(s.nearestEnemy(actor),null);
  s.bots.push(seen);
  assert.equal(s.nearestEnemy(actor),seen);
});

test('a rifle muzzle cannot extend through a container', () => {
  CS.setMap('quay');
  const s = new CS.MainScene();
  const {x,y} = s.muzzlePoint({x:216,y:250,angle:0},CS.Weapons[1]);
  assert.equal(x,229);
  assert.equal(y,250);
  assert.ok(CS.segmentBlocked(x,y,515,250));
});

test('aim widens with movement, distance and bloom, then stops at weapon range', () => {
  const s = new CS.MainScene();
  const velocity = {x:0,y:0};
  const p = {x:0,y:0,sprite:{body:{velocity}},speed:235,bloom:0,weaponSlot:1};
  const aim = x => s.getAimPoint(p,{x,y:0});
  const still = aim(300);
  assert.ok(aim(600).dispA > still.dispA);
  velocity.y=235;
  const moving = aim(300);
  assert.ok(moving.dispP > still.dispP);
  p.bloom=.1;
  assert.ok(aim(300).dispP > moving.dispP);
  assert.equal(aim(2000).aimDist,CS.Weapons[1].range);
  assert.equal(CS.scatter(()=>.5),0);
});

test('guest stealth is 45 percent of the normal movement speed', () => {
  const s = new CS.MainScene();
  let speed;
  s.guestActor = {alive:true,speed:235,weaponSlot:1,fireCd:0,bloom:0,invuln:0,angle:0,
    sprite:{x:60,y:70,setRotation(){},setVelocity(v){speed=v;}}};
  s.remoteInput = {keys:{KeyD:true}};
  s.updateRemoteActor(.02);
  assert.equal(speed,235);
  s.remoteInput.keys.ShiftLeft = true;
  s.updateRemoteActor(.02);
  assert.equal(speed,105.75);
});

test('host charges one guest grenade, synchronizes flight, and detonates once', () => {
  const s = new CS.MainScene();
  CS.SFX = {throwWhoosh(){}};
  s.state = 'playing';
  s.player = {id:1,x:0,y:0,angle:0,grenades:2};
  s.guestActor = {id:2,x:100,y:100,alive:true,grenades:1,angle:0};
  s.grenadeList=[]; s.flashes=[]; s.blasts=[]; s.bullets=[]; s.bots=[s.guestActor];
  s.updateHUD = () => {};
  const throws = [];
  s.explode = (...args) => throws.push(args);
  s.onRemoteInput({kind:'throw',x:950,y:100});
  s.onRemoteInput({kind:'throw',x:950,y:100});
  const snap = s.makeSnapshot();
  assert.equal(snap.grenades.length,1);
  assert.equal(snap.actors[1].grenades,0);
  assert.equal(snap.actors[0].grenades,2);
  for (let i=0;i<50;i++) s.updateGrenades(.05);
  assert.deepEqual(throws,[[580,100,2]]);
  assert.equal(s.makeSnapshot().grenades.length,0);
});

test('pause and resume control the physics world', () => {
  const s = new CS.MainScene();
  s.state = 'playing';
  const calls=[];
  s.physics = {pause:()=>calls.push('pause'),resume:()=>calls.push('resume')};
  CS.Input = {mouse:{down:true,justDown:true}};
  global.document = {getElementById:()=>({classList:{add(){},remove(){}}})};
  s.togglePause();
  assert.equal(s.state,'paused');
  assert.equal(CS.Input.mouse.down,false);
  s.togglePause();
  assert.deepEqual(calls,['pause','resume']);
});

test('a patrolling bot turns into a reversal and brakes on approach', () => {
  const scene = new CS.MainScene();
  scene.elapsed = 0;
  const {x,y} = CS.PLAYER_SPAWN;
  const velocity = {x:0,y:0};
  const bot = {
    sprite:{x,y,body:{velocity},setRotation(){},setAlpha(){},
      setVelocity(x,y){Object.assign(velocity,{x,y});}},
    angle:0,alive:true,speed:160,targetT:1,memoryT:0,patrolT:4,
    patrolTarget:{x:x-160,y},invuln:0,fireCd:0,stuckT:0,flowT:1,
  };
  scene.updateBot(bot,.05);
  assert.ok(Math.abs(bot.angle) <= .35 && velocity.x === 0);
  bot.angle = Math.PI;
  for (let i=0;i<8;i++) scene.updateBot(bot,.05);
  assert.ok(velocity.x < -120);
  bot.patrolTarget.x = x-45;
  for (let i=0;i<4;i++) scene.updateBot(bot,.05);
  assert.ok(velocity.x < 0 && velocity.x > -65);
});

test('pump fires one shell with independent pellets and enforces cycling time', () => {
  const s = new CS.MainScene();
  const gun = CS.Weapons[2];
  assert.equal(gun.id,'pump');
  s.player={alive:true,weaponSlot:2,ammo:gun.mag,x:150,y:250,angle:0,fireCd:0,bloom:0,
    sprite:{body:{velocity:{x:0,y:0}}},speed:235};
  CS.Input={mouse:{x:350,y:250},keys:{}};
  CS.SFX={shot(){}};
  s.bots=[]; s.flashes=[]; s.particles=[]; s.bullets=[];
  s.tryFire(); s.tryFire();
  assert.equal(s.player.ammo,gun.mag-1);
  assert.equal(s.bullets.length,8);
  assert.equal(s.flashes.length,1);
  assert.ok(s.bullets.every(b=>b.maxDist>0 && b.damage===gun.damage));
});

test('sniper hold tightens aim, movement penalizes it, and release fires once', () => {
  const s = new CS.MainScene(), rifle=CS.Weapons[3];
  assert.equal(rifle.id,'sniper');
  CS.Input={mouse:{x:350,y:250}};
  const velocity={x:0,y:0};
  const a=s.player={x:100,y:250,weaponSlot:3,alive:true,ammo:5,fireCd:0,speed:235,bloom:0,sprite:{body:{velocity}}};
  s.state='playing';
  const hip=s.currentSpread();
  s.beginScope(a);
  s.updateFocus(a,.6);
  const still=s.currentSpread();
  assert.equal(CS.walkSpeed(a,false),a.speed*.35);
  assert.ok(still<.004 && hip>.12);
  velocity.x=70;
  assert.ok(s.currentSpread()>still*5);
  velocity.x=0;
  let shots=0;
  s.tryFire=()=>{assert.equal(s.currentSpread(),still); shots++;};
  s.endScope(a,true);
  s.endScope(a,true);
  assert.equal(shots,1);
  assert.equal(s.currentSpread(),hip);
  assert.equal(CS.walkSpeed(a,false),a.speed);
  s.beginScope(a);
  s.endScope(a,false);
  assert.equal(shots,1);
});
