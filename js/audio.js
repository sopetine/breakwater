/* Breakwater // Audio — layered synthesized SFX (Web Audio, no assets) */
window.CS = window.CS || {};

CS.SFX = (() => {
  let actx = null, master = null, noiseBuf = null;

  function init() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain();
    master.gain.value = 0.5;
    master.connect(actx.destination);
    const len = actx.sampleRate * 1;
    noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  function out(pan = 0, vol = 1) {
    const g = actx.createGain();
    g.gain.value = vol;
    if (actx.createStereoPanner) {
      const p = actx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); p.connect(master);
    } else g.connect(master);
    return g;
  }

  function noise(dest, t, dur, vol, filterType, freqStart, freqEnd) {
    const src = actx.createBufferSource();
    src.buffer = noiseBuf;
    const f = actx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freqStart, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    const g = actx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.02);
  }

  function tone(dest, t, type, f0, f1, dur, vol) {
    const o = actx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = actx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function shot(kind = 'm4', pan = 0, vol = 1) {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(pan, vol);
    if (kind === 'sniper') {
      noise(dest,t,.055,.48,'highpass',5600,1800);
      tone(dest,t,'sine',145,36,.28,.55);
      noise(dest,t+.045,.52,.25,'lowpass',2600,140);
      noise(dest,t+.44,.08,.13,'bandpass',3300,1500);
    } else if (kind === 'pump') {
      noise(dest,t+.32,.09,.21,'bandpass',2500,850);
      noise(dest,t+.48,.065,.23,'bandpass',1100,3400);
      noise(dest, t, 0.22, 0.5, 'lowpass', 3200, 300);
      tone(dest, t, 'sine', 160, 45, 0.18, 0.5);
      noise(dest, t, 0.05, 0.3, 'highpass', 4000, 2000);
    } else if (kind === 'bot') {
      noise(dest, t, 0.1, 0.22, 'lowpass', 2200, 500);
      tone(dest, t, 'sine', 120, 50, 0.08, 0.18);
    } else { // m4
      noise(dest, t, 0.12, 0.4, 'lowpass', 2800, 400);
      tone(dest, t, 'sine', 140, 50, 0.1, 0.35);
      noise(dest, t, 0.04, 0.22, 'highpass', 4500, 2500);
    }
  }

  function reload() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.5);
    noise(dest, t, 0.04, 0.25, 'bandpass', 2400, 1200);
    noise(dest, t + 0.12, 0.05, 0.3, 'bandpass', 1800, 900);
    tone(dest, t + 0.12, 'square', 500, 300, 0.05, 0.05);
  }

  function hitmarker() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.5);
    tone(dest, t, 'square', 1600, 1200, 0.05, 0.12);
  }

  function hurt() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.8);
    tone(dest, t, 'sine', 90, 40, 0.25, 0.5);
    noise(dest, t, 0.12, 0.25, 'lowpass', 900, 200);
  }

  function death() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.7);
    tone(dest, t, 'sawtooth', 260, 35, 0.5, 0.25);
    noise(dest, t, 0.3, 0.2, 'lowpass', 1200, 100);
  }

  function footstep(stealth = false) {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out((Math.random() - 0.5) * 0.4, stealth ? 0.08 : 0.16);
    noise(dest, t, 0.05, 0.3, 'lowpass', 500, 150);
  }

  function click() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.4);
    tone(dest, t, 'square', 900, 600, 0.04, 0.08);
  }

  function explosion(pan = 0) {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(pan, 1);
    noise(dest, t, 0.7, 0.9, 'lowpass', 1400, 60);
    tone(dest, t, 'sine', 100, 28, 0.55, 0.7);
    noise(dest, t, 0.12, 0.5, 'highpass', 3000, 1200);
    for (let i = 0; i < 4; i++) noise(dest, t + 0.1 + Math.random() * 0.3, 0.05, 0.15, 'bandpass', 2000 + Math.random() * 2000, 800);
  }

  function throwWhoosh() {
    if (!actx) return;
    const t = actx.currentTime;
    const dest = out(0, 0.5);
    noise(dest, t, 0.22, 0.25, 'bandpass', 700, 2400);
  }

  let ambientOn = false, distantTimer = null;
  function ambientStart() {
    if (!actx || ambientOn) return;
    ambientOn = true;
    // low brown-noise hum
    const len = actx.sampleRate * 2;
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; d[i] = last * 3.5; }
    const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
    const g = actx.createGain(); g.gain.value = 0.05;
    src.connect(f); f.connect(g); g.connect(master); src.start();
    // distant war ambience: faraway gunfire every few seconds
    const schedule = () => {
      if (!ambientOn) return;
      shot('bot', Math.random() * 2 - 1, 0.04 + Math.random() * 0.05);
      distantTimer = setTimeout(schedule, 4000 + Math.random() * 7000);
    };
    distantTimer = setTimeout(schedule, 3000 + Math.random() * 4000);
  }

  return { init, shot, reload, hitmarker, hurt, death, footstep, click, explosion, throwWhoosh, ambientStart };
})();
