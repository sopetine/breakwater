/* Prefer WebRTC and fall back to a WebSocket relay. The host simulates the match for both players. */
window.CS = window.CS || {};

CS.Net = {
  role: null,
  peer: null,
  conn: null,
  room: null,
  guestConnected: false,

  status(text) {
    document.getElementById('mp-status').textContent = text;
  },

  showRoom() {
    const el = document.getElementById('mp-ingame');
    const host = this.role === 'host';
    el.textContent = this.room + (host ? ' · Blue · ' + (this.guestConnected ? 'Red joined' : 'Waiting for Red') : ' · Red · Host on Blue');
    if (this.conn?.open && this.conn === this.relay) el.textContent += ' · Relay';
    if (!host && CS.scene?.state === 'syncing') el.textContent = 'Waiting for host · Syncing position…';
    else if (!host && CS.scene?.rtt) el.textContent += ' · ' + Math.round(CS.scene.rtt) + ' ms';
    el.classList.remove('hidden');
    document.getElementById('pause-copy').classList.toggle('hidden',!host);
  },

  close() {
    clearTimeout(this.timeout);
    clearTimeout(this.fallback);
    clearTimeout(this.retry);
    this.ready = false;
    if (this.role === 'host') history.replaceState(null,'',location.pathname);
    this.role = null;
    const {peer,relay} = this;
    this.peer = this.relay = this.conn = this.room = this.pendingSnapshot = null;
    relay?.close();
    this.guestConnected = false;
    peer?.destroy();
    for (const id of ['share-room','mp-ingame','pause-copy']) document.getElementById(id).classList.add('hidden');
    for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.remove('hidden');
    CS.roomControls();
    this.status('');
  },

  fail(message) {
    this.close();
    this.status(message);
  },

  connect(role, code) {
    this.close();
    this.role = role;
    this.room = code;
    const host = role === 'host';
    this.status(host ? 'Opening room…' : 'Trying a direct connection…');
    CS.roomControls();
    this.timeout = setTimeout(() => {
      if (host) this.fail('Cannot reach the room service. Check your connection and try again.');
      else if (this.relay?.socket?.readyState === WebSocket.OPEN) {
        this.fail('No host answered. Check the link and keep the host tab open.');
      } else this.fail('Cannot reach the host or relay. Check your connection and try again.');
    },18000);
    if (!window.RTCPeerConnection || !window.Peer) return null;
    const options = {config:{iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun.cloudflare.com:3478']}]}};
    try {
      this.peer = host ? new Peer(code,options) : new Peer(options);
    } catch { return null; } // Browsers can expose WebRTC but disable its use.
    const peer = this.peer;
    peer.on('error', () => {
      if (!host && peer === this.peer && !this.conn?.open) this.tryRelay();
    });
    return peer;
  },

  host() {
    if (this.role) return;
    const alphabet = '23456789abcdefghijkmnpqrstuvwxyz';
    const code = 'bw-' + Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>alphabet[n%32]).join('');
    const peer = this.connect('host',code);
    if (crypto.subtle) this.listenRelay();
    if (!peer) return;
    peer.on('open', () => { if (peer === this.peer) this.hostReady(); });
    peer.on('connection', conn => this.onConnection(conn,peer));
    peer.on('disconnected', () => {
      if (peer === this.peer && !peer.destroyed) peer.reconnect();
    });
  },

  hostReady() {
    if (this.ready || this.role !== 'host') return;
    this.ready = true;
    clearTimeout(this.timeout);
    const link = location.origin + location.pathname + '?room=' + this.room;
    const el = document.getElementById('room-link');
    el.href = el.textContent = link;
    history.replaceState(null,'',link);
    document.getElementById('share-room').classList.remove('hidden');
    this.showRoom();
    CS.roomControls();
    this.status('You play Blue. Share the link before or after Deploy.');
  },

  listenRelay() {
    const relay = this.relay = new CS.Relay(this.room,true);
    relay.on('ready', () => this.hostReady());
    relay.on('busy', () => !!this.conn?.open);
    this.onConnection(relay,this.peer);
  },

  onConnection(conn,peer) {
    // An abruptly closed tab can leave a WebRTC channel open for minutes.
    let disconnectTimer;
    conn.on('iceStateChanged', state => {
      clearTimeout(disconnectTimer);
      if (state === 'disconnected') disconnectTimer = setTimeout(() => conn.close(),5000);
    });
    conn.on('open', () => {
      if (peer !== this.peer || this.conn?.open) { conn.close(); return; }
      this.conn = conn;
      this.guestConnected = true;
      this.showRoom();
      const scene = CS.scene;
      if (scene?.netRole === 'host' && scene.state !== 'menu') {
        scene.onGuestJoined();
        // Paused or finished games have no update loop to send the first frame.
        this.sendSnapshot(scene.makeSnapshot());
      } else this.status('Red joined. Press Deploy to start.');
    });
    let backgroundTime;
    conn.on('data', data => {
      if (this.conn !== conn) return;
      CS.scene?.onRemoteInput(data);
      // Hidden tabs lose animation frames. While inputs still arrive, run
      // Phaser physics on the host clock without rendering the canvas.
      if (!document.hidden || CS.scene?.state !== 'playing') { backgroundTime = null; return; }
      if (data?.kind !== 'in') return;
      const now = performance.now(), step = 1000/60;
      backgroundTime = Math.max(backgroundTime ?? now,now-100);
      while (backgroundTime + step <= now) {
        backgroundTime += step;
        CS.game.headlessStep(backgroundTime,step);
      }
    });
    conn.on('close', () => {
      clearTimeout(disconnectTimer);
      if (this.relay === conn) {
        this.relay = null;
        this.retry = setTimeout(() => this.listenRelay(),2000);
      }
      if (this.conn !== conn) return;
      this.conn = null;
      this.guestConnected = false;
      this.showRoom();
      this.status('Red left. The same link still works.');
      CS.scene?.onGuestLeft();
    });
  },

  join(code) {
    if (this.role) return;
    const peer = this.connect('guest',code);
    if (!peer) { this.tryRelay(); return; }
    this.fallback = setTimeout(() => this.tryRelay(),3500);
    peer.on('open', () => {
      if (peer !== this.peer) return;
      const conn = peer.connect(code, {reliable:true});
      conn.on('error', () => { if (conn === this.conn && !conn.open) this.tryRelay(); });
      this.watchHost(conn);
    });
  },

  tryRelay() {
    if (this.role !== 'guest' || this.ready || this.relay) return;
    clearTimeout(this.fallback);
    const peer = this.peer;
    this.peer = this.conn = null;
    peer?.destroy();
    if (!crypto.subtle) {
      this.fail('Open the invitation over HTTPS to use the relay.');
      return;
    }
    if (this.room.length === 9) {
      this.fail('Older room. Both players should refresh and use a new invitation.');
      return;
    }
    this.status('Direct connection unavailable. Trying the relay…');
    const relay = this.relay = new CS.Relay(this.room,false);
    relay.on('full', () => this.fail('Red is already occupied. Only one guest can join.'));
    this.watchHost(relay);
  },

  watchHost(conn) {
    const code = this.room;
    this.conn = conn;
    conn.on('open', () => {
      if (conn !== this.conn) return;
      clearTimeout(this.timeout);
      clearTimeout(this.fallback);
      this.ready = true;
      this.showRoom();
      this.status('Joined ' + code + ' on Red. Waiting for Blue to deploy.');
      for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.add('hidden');
    });
    conn.on('data', data => {
      if (this.conn !== conn || data?.kind !== 'snap') return;
      if (data.fields) {
        data.actors = data.actors.map(row => Object.fromEntries(data.fields.map((key,i)=>[key,row[i]])));
      }
      // Never start a guest simulation before the host assigns its Red actor.
      if (!data.actors.some(a=>a.id === data.me && a.team === 'red')) return;
      if (CS.scene?.netRole === 'guest' && CS.scene.state !== 'menu' && !CS.pendingStart) {
        CS.scene.applySnapshot(data);
        return;
      }
      // Keep the newest frame until Phaser finishes loading the host's map.
      this.pendingSnapshot = data;
      if (CS.pendingStart) return;
      this.status('Connected to ' + code + ' on Red.');
      CS.Settings.map = data.map;
      CS.Settings.mapSize = Object.keys(CS.MAP_SCALES).find(k => CS.MAP_SCALES[k] === data.mapMult);
      CS.Settings.timeOfDay = data.timeOfDay;
      CS.requestStart();
    });
    conn.on('close', () => {
      if (this.conn !== conn) return;
      if (!this.ready) {
        if (conn === this.relay) this.fail('The relay is unreachable. Check your network and try again.');
        else this.tryRelay();
        return;
      }
      if (CS.scene?.netRole === 'guest' && CS.scene.state !== 'menu') CS.scene.onHostLeft();
      else { this.close(); this.status('Room closed. Try joining again.'); }
    });
  },

  sendInput(input) { if (this.role === 'guest' && this.conn?.open) this.conn.send(input); },
  sendSnapshot(snap) {
    if (this.role !== 'host' || !this.conn?.open) return;
    // The relay sends JSON. Write actor keys once per frame after the guest
    // starts timestamping inputs. Keep the initial frame backwards compatible.
    if (this.conn === this.relay && snap.ack && snap.actors.length > 1) {
      const fields = Object.keys(snap.actors[0]);
      const actors = snap.actors.map(a=>fields.map(key=>a[key]));
      this.conn.send({...snap,fields,actors});
    } else this.conn.send(snap);
  },
};
