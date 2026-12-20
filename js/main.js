/* Breakwater // Boot — Phaser game, DOM input, resize, UI wiring */
window.CS = window.CS || {};

CS.Input = {
  keys: {},
  mouse: { x: 800, y: 500, down: false, justDown: false, clientX: 0, clientY: 0 },
};

window.addEventListener('DOMContentLoaded', () => {
  const config = {
    type: Phaser.CANVAS,
    width: CS.VIEW_W,
    height: CS.VIEW_H,
    parent: 'stage',
    backgroundColor: '#1a140e',
    render: { antialias: false, roundPixels: true, pixelArt: true },
    physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, debug: false } },
    scene: [CS.MainScene],
    audio: { noAudio: true },
  };
  const game = new Phaser.Game(config);
  CS.game = game;
  game.canvas.id = 'game-canvas';

  const stage = document.getElementById('stage');
  const input = CS.Input;

  // Reuse one monochrome tile. Classic matches the original 128px grain.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d'), pixels = ctx.createImageData(128,128);
  for (let i=0; i<pixels.data.length; i+=4) {
    pixels.data.fill(Math.random()*255,i,i+3);
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  const texture = 'url(' + tile.toDataURL() + ')';
  const type = document.getElementById('grain-type');
  const strength = document.getElementById('grain-strength');
  const sizes = {fine:84,classic:128,coarse:260,off:128};
  try {
    const saved = localStorage.getItem('breakwater.grain');
    if (saved) {
      const [name,level] = saved.split(':');
      if (Object.hasOwn(sizes,name)) type.value = name;
      if (Number.isFinite(+level)) strength.value = level;
    }
  } catch {} // Private browsing can disable storage.
  function setGrain() {
    const style = document.documentElement.style;
    strength.disabled = type.value === 'off';
    const level = strength.disabled ? 0 : +strength.value;
    style.setProperty('--grain',level ? texture : 'none');
    style.setProperty('--grain-size',sizes[type.value]+'px');
    style.setProperty('--grain-strength',level/100);
    document.getElementById('grain-value').value = level+'%';
    try { localStorage.setItem('breakwater.grain',type.value+':'+strength.value); } catch {}
  }
  type.onchange = strength.oninput = setGrain;
  setGrain();

  // ---- resize: keep a fixed game viewport and scale it to the window ----
  function resize() {
    const scale = Math.min(window.innerWidth / CS.VIEW_W, window.innerHeight / CS.VIEW_H);
    input.pxPerUnit = scale;
    stage.style.width = CS.VIEW_W * scale + 'px';
    stage.style.height = CS.VIEW_H * scale + 'px';
    updateMouseWorld();
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- mouse: convert screen coordinates through the current camera ----
  function updateMouseWorld() {
    const rect = game.canvas.getBoundingClientRect();
    const cam = CS.scene && CS.scene.cameras ? CS.scene.cameras.main : null;
    const zoom = cam ? cam.zoom : 1;
    input.mouse.x = (cam ? cam.scrollX : 0) + (input.mouse.clientX - rect.left) / rect.width * CS.VIEW_W / zoom;
    input.mouse.y = (cam ? cam.scrollY : 0) + (input.mouse.clientY - rect.top) / rect.height * CS.VIEW_H / zoom;
  }
  CS.updateMouseWorld = updateMouseWorld;
  input.mouse.clientX = window.innerWidth / 2;
  input.mouse.clientY = window.innerHeight / 2;
  updateMouseWorld();

  function updateMouse(e) {
    input.mouse.clientX = e.clientX;
    input.mouse.clientY = e.clientY;
    updateMouseWorld();
  }
  let aimId = null, moveId = null;
  game.canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || aimId === e.pointerId) updateMouse(e);
  });
  game.canvas.addEventListener('pointerdown', e => {
    if (aimId !== null || CS.scene?.state !== 'playing') return;
    e.preventDefault();
    aimId = e.pointerId;
    game.canvas.setPointerCapture(aimId);
    updateMouse(e);
    if (e.button === 0) {
      if (CS.scene.player.weaponSlot === 3) CS.scene.beginScope();
      else input.mouse.down = input.mouse.justDown = true;
    }
    if (e.button === 2) CS.scene.beginGrenadeTarget();
  });
  function release(e) {
    if (e.pointerId !== aimId) return;
    aimId = null;
    input.mouse.down = false;
    if (CS.scene?.player.scoping) {
      if (e.type === 'pointerup') updateMouse(e);
      CS.scene.endScope(CS.scene.player,e.type === 'pointerup' && e.button === 0);
    }
    if (e.type === 'pointerup' && e.button === 2) CS.scene.releaseGrenade();
    else if (CS.scene) CS.scene.targeting = false;
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) game.canvas.addEventListener(type, release);
  stage.addEventListener('contextmenu', e => e.preventDefault());

  const stick = document.getElementById('stick');
  function move(e) {
    if (e.pointerId !== moveId) return;
    const r = stick.getBoundingClientRect();
    const x = e.clientX - r.left - r.width/2, y = e.clientY - r.top - r.height/2;
    const scale = Math.min(1, 34/(Math.hypot(x,y)||1));
    stick.firstElementChild.style.transform = 'translate('+x*scale+'px,'+y*scale+'px)';
    input.keys.KeyD = x*scale > 12; input.keys.KeyA = x*scale < -12;
    input.keys.KeyW = y*scale < -12; input.keys.KeyS = y*scale > 12;
  }
  stick.onpointerdown = e => {
    if (moveId !== null) return;
    moveId = e.pointerId;
    stick.setPointerCapture(moveId);
    move(e);
  };
  stick.onpointermove = move;
  stick.onlostpointercapture = e => {
    if (moveId !== e.pointerId) return;
    moveId = null;
    stick.firstElementChild.style.transform = '';
    input.keys.KeyD = input.keys.KeyA = input.keys.KeyW = input.keys.KeyS = false;
  };
  document.getElementById('swap').onclick = () => CS.scene.switchWeapon(CS.scene.player.weaponSlot%3+1);
  document.getElementById('reload').onclick = () => CS.scene.tryReload();
  document.getElementById('frag').onclick = () => CS.scene.quickGrenade();
  document.getElementById('time').onclick = () => CS.scene.toggleDayNight();
  document.getElementById('hold').onclick = () => CS.scene.togglePause();
  document.getElementById('walk').onclick = e => {
    input.keys.ShiftLeft = !input.keys.ShiftLeft;
    e.currentTarget.setAttribute('aria-pressed', String(input.keys.ShiftLeft));
  };

  // ---- keyboard ----
  window.addEventListener('keydown', e => {
    if (!document.body.classList.contains('deployed')) return;
    input.keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat || !CS.scene) return;
    if (e.code === 'KeyR') CS.scene.tryReload();
    if (e.code === 'KeyG') CS.scene.quickGrenade();
    if (e.code === 'Escape') CS.scene.togglePause();
    if (e.code === 'Digit1' || e.code === 'Numpad1') CS.scene.switchWeapon(1);
    if (e.code === 'Digit2' || e.code === 'Numpad2') CS.scene.switchWeapon(2);
    if (e.code === 'Digit3' || e.code === 'Numpad3') CS.scene.switchWeapon(3);
    if (e.code === 'KeyT') CS.scene.toggleDayNight();
  });
  window.addEventListener('keyup', e => { input.keys[e.code] = false; });
  window.addEventListener('blur', () => {
    input.keys = {}; input.mouse.down = input.mouse.justDown = false;
    aimId = null;
    CS.scene?.endScope();
  });

  window.addEventListener('pagehide', () => {
    if (CS.Net.conn?.open) CS.Net.conn.close({flush:true});
  });

  // ---- UI buttons ----
  function readSettings() {
    CS.Settings.blueBots = Math.max(0, Math.min(5, parseInt(document.getElementById('set-blue').value) || 0));
    CS.Settings.redBots = Math.max(0, Math.min(7, parseInt(document.getElementById('set-red').value) || 0));
    CS.Settings.difficulty = document.getElementById('set-diff').value;
    CS.Settings.mode = document.getElementById('set-mode').value;
    CS.Settings.map = document.getElementById('set-level').value;
    CS.Settings.mapSize = document.getElementById('set-map').value;
    CS.Settings.darkness = parseFloat(document.getElementById('set-dark').value);
    CS.Settings.timeOfDay = document.getElementById('set-time').value;
  }
  document.getElementById('set-dark').addEventListener('input', e => {
    CS.Settings.darkness = parseFloat(e.target.value);
    if (CS.scene) CS.scene.applyDayParams();
  });
  document.getElementById('set-time').addEventListener('change', e => {
    if (CS.scene) CS.scene.setTimeOfDay(e.target.value);
    else CS.Settings.timeOfDay = e.target.value;
  });
  const mode = document.getElementById('set-mode');
  const codeInput = document.getElementById('mp-code');
  const deploy = document.getElementById('start-btn');
  const host = document.getElementById('mp-host-btn');
  const join = document.getElementById('mp-join-btn');
  CS.roomControls = () => {
    const multi = mode.value === 'multiplayer';
    const hosting = CS.Net.role === 'host';
    const invited = multi && !!codeInput.value.trim();
    document.body.classList.toggle('invited',invited);
    document.getElementById('mp').classList.toggle('hidden',!multi);
    deploy.classList.toggle('hidden',multi && !hosting);
    deploy.disabled = multi && !CS.Net.ready;
    host.disabled = join.disabled = codeInput.disabled = !!CS.Net.role;
    host.parentElement.classList.toggle('hidden',hosting);
  };
  mode.onchange = () => {
    if (mode.value === 'single') CS.Net.close();
    CS.roomControls();
  };
  codeInput.oninput = () => {
    CS.Net.status('');
    CS.roomControls();
  };
  deploy.onclick = () => {
    if (mode.value === 'multiplayer' && (CS.Net.role !== 'host' || !CS.Net.ready)) return;
    readSettings();
    CS.requestStart();
  };
  function menu() {
    CS.Net.close();
    location.replace(location.pathname);
  }
  document.getElementById('menu-btn').onclick = menu;
  document.getElementById('end-settings-btn').onclick = menu;
  document.getElementById('restart-btn').onclick = CS.requestStart;
  host.onclick = () => {
    if (!codeInput.value.trim()) CS.Net.host();
  };
  join.onclick = () => {
    const value = codeInput.value.trim();
    const code = (value.match(/[?&]room=([^&#]+)/)?.[1] || value).toLowerCase();
    if (!/^bw-(?:[a-z0-9]{6}|[a-z0-9]{20})$/.test(code)) { CS.Net.status('Enter a room code or paste the invite link.'); return; }
    codeInput.value = code;
    CS.SFX.init();
    CS.Net.join(code);
  };
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam) {
    mode.value = 'multiplayer';
    codeInput.value = roomParam;
    CS.Net.status('Join ' + roomParam + ' on Red. The host plays Blue.');
  }
  CS.roomControls();
  for (const id of ['copy-room','pause-copy']) {
    const button = document.getElementById(id);
    const label = button.textContent;
    button.onclick = async () => {
      const link = document.getElementById('room-link').href;
      try {
        await navigator.clipboard.writeText(link);
        button.textContent = 'Copied';
        setTimeout(() => { button.textContent = label; },1600);
      } catch { window.prompt('Copy room link',link); }
    };
  }
  document.getElementById('resume-btn').addEventListener('click', () => CS.scene.togglePause());
  document.getElementById('pause-restart-btn').addEventListener('click', () => {
    document.getElementById('pause-screen').classList.add('hidden');
    CS.requestStart();
  });
});
