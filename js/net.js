/* PeerJS WebRTC data channel. The host simulates the match for both players. */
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
    el.classList.remove('hidden');
    document.getElementById('pause-copy').classList.toggle('hidden',!host);
  },

  close() {
    clearTimeout(this.timeout);
    if (this.role === 'host') history.replaceState(null,'',location.pathname);
    this.role = null;
    const peer = this.peer;
    this.peer = this.conn = this.room = this.pendingSnapshot = null;
    this.guestConnected = false;
    peer?.destroy();
    for (const id of ['share-room','mp-ingame','pause-copy']) document.getElementById(id).classList.add('hidden');
    for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.remove('hidden');
    CS.roomControls();
    this.status('');
  },

  connect(role, code) {
    this.close();
    this.role = role;
    this.room = code;
    const host = role === 'host';
    this.status(host ? 'Opening room…' : 'Joining room…');
    const peer = this.peer = host ? new Peer(code) : new Peer();
    CS.roomControls();
    const fail = message => {
      if (this.peer !== peer || this.conn?.open || (host && peer.open)) return;
      this.close();
      this.status(message + ' Try again.');
    };
    this.timeout = setTimeout(() => fail('Connection timed out.'), 18000);
    peer.on('error', err => fail('Connection failed (' + err.type + ').'));
    return peer;
  },

  host() {
    if (this.role) return;
    const code = 'bw-' + Math.random().toString(36).slice(2, 8).padEnd(6,'0');
    const peer = this.connect('host',code);
    peer.on('open', () => {
      if (peer !== this.peer) return;
      clearTimeout(this.timeout);
      const link = location.origin + location.pathname + '?room=' + code;
      const el = document.getElementById('room-link');
      el.href = el.textContent = link;
      history.replaceState(null,'',link);
      document.getElementById('share-room').classList.remove('hidden');
      this.showRoom();
      CS.roomControls();
      this.status('You play Blue. Share the link before or after Deploy.');
    });
    peer.on('connection', conn => this.onConnection(conn,peer));
    peer.on('disconnected', () => {
      if (peer === this.peer && !peer.destroyed) peer.reconnect();
    });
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
    conn.on('data', data => {
      if (this.conn === conn) CS.scene?.onRemoteInput(data);
    });
    conn.on('close', () => {
      clearTimeout(disconnectTimer);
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
    peer.on('open', () => {
      if (peer !== this.peer) return;
      const conn = this.conn = peer.connect(code, {reliable:true});
      conn.on('open', () => {
        if (conn !== this.conn) return;
        clearTimeout(this.timeout);
        this.showRoom();
        this.status('Joined ' + code + ' on Red. Waiting for Blue to deploy.');
        for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.add('hidden');
      });
      conn.on('data', data => {
        if (this.conn !== conn || data?.kind !== 'snap') return;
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
        if (CS.scene?.netRole === 'guest' && CS.scene.state !== 'menu') CS.scene.onHostLeft();
        else { this.close(); this.status('Room closed. Try joining again.'); }
      });
    });
  },

  sendInput(input) { if (this.role === 'guest' && this.conn?.open) this.conn.send(input); },
  sendSnapshot(snap) { if (this.role === 'host' && this.conn?.open) this.conn.send(snap); },
};
