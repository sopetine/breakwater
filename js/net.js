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

  close() {
    clearTimeout(this.timeout);
    this.role = null;
    const peer = this.peer;
    this.peer = this.conn = this.room = null;
    this.guestConnected = false;
    peer?.destroy();
    for (const id of ['room-link','mp-ingame']) document.getElementById(id).classList.add('hidden');
    for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.remove('hidden');
    document.getElementById('start-btn').disabled = false;
    this.status('');
  },

  connect(role, code) {
    this.close();
    this.role = role;
    this.room = code;
    const host = role === 'host';
    this.status(host ? 'Opening room…' : 'Joining room…');
    document.getElementById('start-btn').disabled = true;
    const peer = this.peer = host ? new Peer(code) : new Peer();
    const fail = message => {
      if (this.peer !== peer || this.conn?.open) return;
      this.close();
      this.status(message + ' Try again.');
    };
    this.timeout = setTimeout(() => fail('Connection timed out.'), 18000);
    peer.on('error', err => fail('Connection failed (' + err.type + ').'));
    return peer;
  },

  host() {
    if (this.role === 'host') return;
    const code = 'bw-' + Math.random().toString(36).slice(2, 8);
    const peer = this.connect('host',code);
    peer.on('open', () => {
      clearTimeout(this.timeout);
      const link = location.origin + location.pathname + '?room=' + code;
      const el = document.getElementById('room-link');
      el.href = el.textContent = link;
      el.classList.remove('hidden');
      const room = document.getElementById('mp-ingame');
      room.textContent = 'Room ' + code;
      room.classList.remove('hidden');
      document.getElementById('start-btn').disabled = false;
      this.status('Share the room link, then press Deploy.');
    });
    peer.on('connection', conn => this.onConnection(conn));
    peer.on('disconnected', () => {
      if (peer === this.peer && !peer.destroyed) peer.reconnect();
    });
  },

  onConnection(conn) {
    conn.on('open', () => {
      if (this.conn?.open) { conn.close(); return; }
      this.conn = conn;
      this.guestConnected = true;
      this.status('Friend connected. Press Deploy.');
      CS.scene?.onGuestJoined();
    });
    conn.on('data', data => {
      if (this.conn === conn) CS.scene?.onRemoteInput(data);
    });
    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.conn = null;
      this.guestConnected = false;
      this.status('Guest left the room.');
      CS.scene?.onGuestLeft();
    });
  },

  join(code) {
    const peer = this.connect('guest',code);
    peer.on('open', () => {
      const conn = this.conn = peer.connect(code, {reliable:true});
      conn.on('open', () => {
        clearTimeout(this.timeout);
        this.status('Connected · waiting for host');
        for (const id of ['restart-btn','pause-restart-btn']) document.getElementById(id).classList.add('hidden');
      });
      conn.on('data', data => {
        if (this.conn !== conn || data?.kind !== 'snap') return;
        if (CS.scene && CS.scene.netRole !== 'guest') CS.requestStart();
        CS.scene?.applySnapshot(data);
      });
      conn.on('close', () => {
        if (this.conn !== conn) return;
        if (CS.scene?.netRole === 'guest') CS.scene.onHostLeft();
        else { this.close(); this.status('Room closed. Try joining again.'); }
      });
    });
  },

  sendInput(input) { if (this.role === 'guest' && this.conn?.open) this.conn.send(input); },
  sendSnapshot(snap) { if (this.role === 'host' && this.conn?.open) this.conn.send(snap); },
};
