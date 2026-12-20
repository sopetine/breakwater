const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.window = global;
global.Phaser = {Scene:class {}};
for (const file of ['world','entities','visibility','scene','net']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..','js',file+'.js'),'utf8'));
}

test('a late guest uses the red deployment and never gives the host vision', () => {
  CS.setMap('dust',2);
  const s = new CS.MainScene();
  s.player = {team:'blue',...CS.PLAYER_SPAWN};
  s.netRole='host'; s.mapId='dust'; s.bots=[]; s.visInstances=[];
  const sprite = {width:64,setDepth(){return this;},setOrigin(){return this;},
    setVisible(v){this.visible=v;},body:{setCircle(){},setOffset(){},setCollideWorldBounds(){}}};
  s.physics={add:{sprite:()=>sprite,collider:()=>({})}};
  s.add={image:()=>sprite};
  s.onGuestJoined();
  const a=s.guestActor;
  assert.equal(a.team,'red');
  assert.ok(CS.RedSpawns.some(([x,y])=>x===a.x && y===a.y));
  assert.equal(a.sprite.visible,false);
  assert.equal(s.visInstances.length,0);
  s.onGuestJoined();
  assert.equal(s.bots.length,1);
});

test('red player bullets ignore red allies and hit the host', () => {
  CS.setMap('dust',2);
  const s=new CS.MainScene();
  const {x,y}=CS.PLAYER_SPAWN;
  s.player={x:x+110,y,r:13,team:'blue',alive:true};
  const guest={x,y,angle:0,team:'red',weaponSlot:3,ammo:5,fireCd:0,alive:true,bloom:0};
  s.bots=[guest,{x:x+60,y,team:'red',alive:true,r:13}];
  s.bullets=[]; s.particles=[]; s.impactFlashes=[]; s.flashes=[];
  CS.SFX={shot(){}};
  s.tryFire(guest,{tx:s.player.x,ty:y,dispA:0,dispP:0,baseAngle:0,disp:1});
  assert.equal(s.bullets[0].team,'red');
  let victim;
  s.damageEntity = target => {victim=target;};
  s.updateBullets(.04);
  assert.equal(victim,s.player);
});

test('guest grenades hit blue actors and spare other red actors', () => {
  const s=new CS.MainScene();
  const {x,y}=CS.PLAYER_SPAWN;
  s.player={id:1,x,y,alive:true,team:'blue'};
  s.guestActor={id:2,x:x+140,y,alive:true,team:'red'};
  s.bots=[s.guestActor,{id:3,x,y,alive:true,team:'red'},{id:4,x:x+20,y,alive:true,team:'blue'}];
  s.blasts=[];s.particles=[];s.addDecal=s.addTrauma=()=>{};
  CS.SFX={explosion(){}};
  const hits=[];
  s.damageEntity=(a,dmg,team,owner)=>hits.push([a.id,team,owner.id]);
  s.explode(x,y,2);
  assert.deepEqual(hits,[[1,'red',2],[4,'red',2]]);
});

test('a late join receives the current paused match immediately and leaves the host room intact', () => {
  const {EventEmitter} = require('node:events');
  const peer = new EventEmitter(), conn = new EventEmitter();
  const frames = [];
  conn.open = true;
  conn.send = frame => frames.push(frame);
  const net = Object.assign(Object.create(CS.Net),{peer,role:'host',room:'bw-abcdef',showRoom(){},status(){}});
  CS.scene = {
    netRole:'host',state:'paused',scoreBlue:3,scoreRed:4,
    onGuestJoined(){this.guestActor={id:9};},
    onGuestLeft(){this.guestActor=null;},
    makeSnapshot(){return {me:this.guestActor.id,state:this.state,blue:this.scoreBlue,red:this.scoreRed};},
  };
  net.onConnection(conn,peer);
  conn.emit('open');
  assert.deepEqual(frames,[{me:9,state:'paused',blue:3,red:4}]);
  conn.emit('close');
  assert.equal(net.guestConnected,false);
  assert.equal(net.room,'bw-abcdef');
  assert.equal(net.peer,peer);
  assert.equal(CS.scene.guestActor,null);
});

test('guest predicts movement against cover and replays only unacknowledged steps', () => {
  CS.setMap('quay',1);
  const s = new CS.MainScene();
  const p=s.player={x:150,y:250,r:13,speed:235,sprite:{setPosition(){}}};
  s.moves=[];
  for (let i=1;i<=4;i++) s.predictMovement(235,0,.04,i);
  assert.ok(Math.abs(p.x-187.6)<.01);
  s.reconcileMovement({x:169,y:250},3);
  assert.deepEqual(s.moves.map(m=>m.at),[3,4]);
  assert.ok(Math.abs(s.correction.x)<1,'an old host position should not rewind current movement');
  for (let i=5;i<22;i++) s.predictMovement(235,0,.04,i);
  assert.ok(p.x<=217 && p.x>206 && !CS.collidesWall(p.x,p.y,p.r));
  s.predictMovement(0,235,.04,22);
  assert.ok(p.y>259,'the player should slide along the wall');
});

test('predicted guest projectiles cannot damage the host or award points', () => {
  CS.setMap('dust',2);
  const {x,y}=CS.PLAYER_SPAWN;
  const s=new CS.MainScene();
  s.netRole='guest';
  s.player={x,y,r:13,team:'red',alive:true};
  s.bots=[{x:x+45,y,r:13,team:'blue',alive:true}];
  s.damageEntity=()=>assert.fail('only the host should apply damage');
  s.bullets=[{x,y,vx:1500,vy:0,life:1,team:'red',owner:s.player}];
  s.updateBullets(.05);
  assert.equal(s.bullets.length,0);
});

test('old acknowledgements cannot undo a guest weapon change, but the host still controls HP and ammo', () => {
  const s=new CS.MainScene();
  const p=s.player={netId:4,netTarget:{},alive:true,weaponSlot:2,ammo:5,hp:100};
  s.state='playing';
  s.weaponAt=150;
  s.lastAck=100;
  const state={id:4,alive:true,weaponSlot:1,ammo:30,hp:66,fireCd:0,reloadT:0};
  s.applyNetActor(p,state,100);
  assert.deepEqual([p.weaponSlot,p.ammo,p.hp],[2,5,66]);
  s.lastAck=160;
  s.applyNetActor(p,{...state,weaponSlot:2,ammo:4},160);
  assert.equal(p.ammo,4);
});

test('a host without input timestamps still corrects the guest position and loadout', () => {
  const s=new CS.MainScene();
  const p=s.player={netId:8,netTarget:{},alive:true,x:1330,y:500,weaponSlot:1,ammo:29,
    sprite:{setPosition(x,y){this.x=x;this.y=y;return this;},setRotation(){}}};
  s.state='playing'; s.lastAck=0; s.weaponAt=50; s.moves=[{at:80,dx:20,dy:0}];
  s.applyNetActor(p,{id:8,x:700,y:400,alive:true,weaponSlot:1,ammo:27});
  assert.deepEqual([p.x,p.y,p.sprite.x,p.sprite.y,p.ammo,s.moves.length],[700,400,700,400,27,0]);
});

test('the host releases held movement and auto-fire when guest updates stop', () => {
  const s=new CS.MainScene();
  let velocity;
  s.state='playing';
  s.guestActor={alive:true,invuln:0,fireCd:0,bloom:0,weaponSlot:1,speed:235,
    sprite:{x:240,y:240,setRotation(){},setVelocity(...v){velocity=v;}}};
  CS.Input={mouse:{}};
  s.getAimPoint=()=>({});
  s.tryFire=()=>assert.fail('stale input cannot keep firing');
  s.onRemoteInput({kind:'in',keys:{KeyD:true},mouse:{x:300,y:240},fire:true,at:20});
  s.remoteInputAt-=1500;
  s.updateRemoteActor(.016);
  assert.deepEqual(velocity,[0,0]);
});

test('a frozen host rolls back prediction and receives neutral inputs until it replies', () => {
  const s=new CS.MainScene(), sent=[];
  s.netRole='guest'; s.state='playing'; s.confirmedAt=performance.now()-2000;
  s.inputT=0; s.moves=[{dx:30}]; s.bullets=[]; s.flashes=[]; s.grenadeList=[];
  const p=s.player={netId:8,netTarget:{id:8,x:300,y:400,alive:true,weaponSlot:1,ammo:25},
    x:680,y:400,alive:true,weaponSlot:1,sprite:{setPosition(){return this;},setRotation(){},setVelocity(){}}};
  CS.Input={keys:{KeyD:true},mouse:{x:420,y:400,down:true,justDown:true}};
  const net=CS.Net;
  CS.Net={sendInput:m=>sent.push(m),showRoom(){}};
  s.updatePlayer=()=>assert.fail('prediction must stop');
  for (const fn of ['updateVisuals','drawOverlay','updateHUD','updateCamera']) s[fn]=()=>{};
  try {
    s.updateGuest(.016);
    assert.equal(s.state,'syncing');
    assert.deepEqual([p.x,p.y,p.ammo,s.moves.length],[300,400,25,0]);
    assert.equal(sent.length,1);
    assert.deepEqual([sent[0].kind,sent[0].keys,sent[0].fire],['in',{},false]);
  } finally { CS.Net=net; }
});

test('a hidden host advances physics from elapsed host time while guest controls arrive', t => {
  const {EventEmitter}=require('node:events');
  const conn=new EventEmitter();
  const net=Object.assign(Object.create(CS.Net),{conn});
  const prev=CS.scene;
  let now=100, steps=0;
  t.mock.method(performance,'now',()=>now);
  global.document={hidden:true};
  CS.scene={state:'playing',onRemoteInput(){}};
  CS.game={headlessStep(){steps++;}};
  t.after(()=>{delete global.document; delete CS.game; CS.scene=prev;});
  net.onConnection(conn,null);
  const input=()=>conn.emit('data',{kind:'in',at:1e8});
  input();
  now+=35;
  input();
  input();
  assert.equal(steps,2);
  document.hidden=false;
  now+=40;
  input();
  assert.equal(steps,2);
});
