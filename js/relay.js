/* One encrypted, ephemeral WebSocket channel per invitation. */
window.CS = window.CS || {};

CS.Relay = class {
  constructor(code, host) {
    this.host = host;
    this.handlers = {};
    this.open = false;
    this.outgoing = this.incoming = Promise.resolve();
    this.connect(code).catch(() => this.close());
  }

  on(event, handler) { this.handlers[event] = handler; }

  async connect(code) {
    const encoder = new TextEncoder();
    const digest = label => crypto.subtle.digest('SHA-256',encoder.encode(label + code));
    const channel = Array.from(new Uint8Array(await digest('breakwater-room:')),
      byte => byte.toString(16).padStart(2,'0')).join('');
    this.key = await crypto.subtle.importKey('raw',await digest('breakwater-game:'),
      'AES-GCM',false,['encrypt','decrypt']);
    if (this.closed) return;
    const ws = this.socket = new WebSocket('wss://itty.ws/c/' + channel + '?announce=true');
    ws.onopen = () => {
      if (this.closed) return;
      if (this.host) this.handlers.ready();
      else {
        this.send({kind:'join'});
        this.retry = setInterval(() => this.send({kind:'join'}),1500);
      }
    };
    ws.onmessage = event => {
      // Keep actions in order even when successive decryptions take different times.
      this.incoming = this.incoming.then(() => this.receive(event.data)).catch(() => this.close());
    };
    ws.onclose = () => this.close();
  }

  async receive(raw) {
    const packet = JSON.parse(raw);
    if (packet.self) { this.id = packet.uid; return; }
    if (packet.type === 'leave' && this.open && packet.uid === this.remote) { this.close(); return; }
    if (typeof packet.message !== 'string' || this.closed) return;
    let frame;
    try {
      const bytes = Uint8Array.from(atob(packet.message),c=>c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},
        this.key,bytes.subarray(12));
      frame = JSON.parse(new TextDecoder().decode(plain));
    } catch { return; } // Ignore messages without the invitation key.
    if (this.closed || (frame.to && frame.to !== this.id)) return;
    const {data} = frame;
    if (this.host && data.kind === 'join') {
      if ((this.remote && this.remote !== packet.uid) || (!this.open && this.handlers.busy())) {
        this.send({kind:'full'},packet.uid);
        return;
      }
      this.send({kind:'accepted'},packet.uid);
    } else if (!this.host && data.kind === 'full') {
      this.handlers.full();
      return;
    } else if (this.host || data.kind !== 'accepted') {
      if (this.open && packet.uid === this.remote) this.handlers.data(data);
      return;
    }
    if (!this.open) {
      clearInterval(this.retry);
      this.remote = packet.uid;
      this.open = true;
      this.handlers.open();
    }
  }

  send(data,to=this.remote) {
    if (this.closed || this.socket?.readyState !== WebSocket.OPEN) return;
    // Drop superseded movement frames under pressure, never discrete controls.
    if (this.socket.bufferedAmount > 32000 && (data.kind === 'in' ||
      (data.kind === 'snap' && data.state === 'playing'))) return;
    const plain = new TextEncoder().encode(JSON.stringify({to,data}));
    this.outgoing = this.outgoing.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv},this.key,plain);
      const bytes = new Uint8Array(12+cipher.byteLength);
      bytes.set(iv); bytes.set(new Uint8Array(cipher),12);
      if (this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify(btoa(String.fromCharCode(...bytes))));
      }
    }).catch(() => this.close());
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.retry);
    this.open = false;
    this.socket?.close();
    this.handlers.close();
  }
};
