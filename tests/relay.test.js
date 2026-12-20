const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');

global.window = global;
require('../js/relay.js');
require('../js/net.js');

test('a stalled WebRTC join switches once, retaining the invitation and ignoring late events', () => {
  const Original = CS.Relay;
  const room = 'bw-abcdefghijklmnopqrst';
  const peer = new EventEmitter();
  peer.destroy = () => {peer.destroyed = true;};
  const direct = new EventEmitter();
  peer.connect = () => direct;
  const net = Object.assign(Object.create(CS.Net),{
    connect(role,code) {this.role=role;this.room=code;return this.peer=peer;},
    status(){},
  });
  CS.Relay = class extends EventEmitter {
    constructor(code,host){super();this.code=code;this.host=host;}
  };
  try {
    net.join(room);
    peer.emit('open');
    assert.equal(net.conn,direct);
    net.tryRelay();
    const relay = net.conn;
    direct.emit('open');
    direct.emit('close');
    net.tryRelay();
    assert.equal(peer.destroyed,true);
    assert.equal(net.conn,relay);
    assert.equal(relay.code,room);
    assert.equal(relay.host,false);
  } finally { CS.Relay=Original; clearTimeout(net.fallback); }
});

test('a working direct connection never switches to the relay', () => {
  const direct = {open:true};
  const net = Object.assign(Object.create(CS.Net),{role:'guest',conn:direct,ready:true});
  net.tryRelay();
  assert.equal(net.conn,direct);
});

test('relay handshake, ordered inputs, single guest and disconnect', async t => {
  const sockets = [];
  const code = 'bw-abcdefghijklmnopqrst';
  const original = global.WebSocket;
  global.WebSocket = class {
    static OPEN = 1;
    constructor(url){this.url=url;this.frames=[];this.readyState=1;sockets.push(this);}
    send(raw){this.frames.push(JSON.parse(raw));}
    close(){this.readyState=3;}
  };
  const host = new CS.Relay(code,true), guest = new CS.Relay(code,false);
  t.after(()=>{host.close();guest.close();global.WebSocket=original;});
  const events = [];
  for (const conn of [host,guest]) {
    conn.on('open',()=>events.push(conn.host?'host':'guest'));
    conn.on('close',()=>events.push('left'));
    conn.on('data',msg=>events.push(msg.kind));
  }
  host.on('busy',()=>false);
  await t.waitFor(()=>assert.equal(sockets.length,2));
  assert.equal(host.socket.url,guest.socket.url);
  assert.ok(!host.socket.url.includes(code));
  const receive = (to,uid,message) => to.receive(JSON.stringify({uid,message}));
  host.id='blue'; guest.id='red';
  guest.socket.onopen();
  await guest.outgoing;
  const hello=guest.socket.frames.shift();
  await receive(host,'red',hello);
  await host.outgoing;
  await receive(guest,'blue',host.socket.frames.shift());
  assert.deepEqual(events,['host','guest']);
  guest.send({kind:'scope'});
  guest.send({kind:'release'});
  await guest.outgoing;
  await receive(host,'other',hello);
  await receive(host,'other',guest.socket.frames[0]);
  await receive(host,'red','bad frame');
  for (const msg of guest.socket.frames) {
    assert.ok(!msg.includes('scope'));
    await receive(host,'red',msg);
  }
  await host.receive(JSON.stringify({type:'leave',uid:'red'}));
  assert.deepEqual(events,['host','guest','scope','release','left']);
  assert.equal(host.open,false);
});

test('compact relay frames restore every actor field and leave direct frames unchanged', () => {
  const conn = new EventEmitter();
  conn.open = true;
  let received;
  CS.scene = {netRole:'guest',state:'playing',applySnapshot(data){received=data;}};
  const guest = Object.assign(Object.create(CS.Net),{role:'guest'});
  guest.watchHost(conn);
  const host = Object.assign(Object.create(CS.Net),{role:'host',conn,relay:conn});
  const actors = Array.from({length:10},(_,id)=>({id,team:id%2?'blue':'red',name:'BOT',alive:true,
    hp:100,x:id*123,y:367,angle:1.2,weaponSlot:1,ammo:16,reloading:false}));
  const frame = {kind:'snap',me:2,ack:1,actors};
  conn.emit('data',{...frame,me:null});
  conn.emit('data',{...frame,me:1});
  assert.equal(received,undefined);
  const original = JSON.stringify(frame);
  conn.send = data=>{
    const wire = JSON.stringify(data);
    assert.ok(wire.length < original.length*.65);
    conn.emit('data',JSON.parse(wire));
  };
  host.sendSnapshot(frame);
  assert.deepEqual(received.actors,actors);
  assert.equal(JSON.stringify(frame),original);
  host.relay = null;
  conn.send = data=>assert.equal(data,frame);
  host.sendSnapshot(frame);
});
