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
