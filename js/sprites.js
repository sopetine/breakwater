/* Breakwater // Sprites — procedural textures drawn to raw canvases (no image assets) */
window.CS = window.CS || {};

CS.Sprites = (() => {
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function rr(ctx, x, y, w, h, r) { // rounded rect
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  const TEAM = {
    blue: { main: '#4d82e6', dark: '#2c4f96', light: '#8fb2f2', helmet: '#22386b', gear: '#232a38' },
    red:  { main: '#d84a4a', dark: '#8f2c2c', light: '#f29a9a', helmet: '#5e2222', gear: '#33201f' },
  };

  function drawSoldier(ctx, team, weapon) {
    const C = TEAM[team];
    const cx = 32, cy = 32; // facing +x (right)
    // legs
    ctx.fillStyle = '#1d2126';
    rr(ctx, 15, 21, 15, 8, 3);
    rr(ctx, 15, 35, 15, 8, 3);
    ctx.fillStyle = '#12151a'; // boots
    rr(ctx, 13, 21, 5, 8, 2);
    rr(ctx, 13, 35, 5, 8, 2);
    // knee pads
    ctx.fillStyle = C.gear;
    rr(ctx, 24, 21, 5, 8, 2);
    rr(ctx, 24, 35, 5, 8, 2);
    // backpack (behind torso)
    ctx.fillStyle = C.gear; ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1;
    rr(ctx, 17, 25, 9, 14, 3); ctx.stroke();
    ctx.fillStyle = C.dark;
    ctx.fillRect(19, 28, 5, 3); ctx.fillRect(19, 33, 5, 3);
    // torso with radial shading
    const tg = ctx.createRadialGradient(26, cy - 4, 2, 30, cy, 17);
    tg.addColorStop(0, C.light); tg.addColorStop(0.45, C.main); tg.addColorStop(1, C.dark);
    ctx.fillStyle = tg;
    ctx.strokeStyle = C.light; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(30, cy, 14, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // vest + pouches
    ctx.fillStyle = C.dark;
    ctx.beginPath(); ctx.ellipse(32, cy, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.gear;
    rr(ctx, 29, cy - 6, 4, 4, 1); rr(ctx, 29, cy + 2, 4, 4, 1);
    ctx.strokeStyle = C.light; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(26, cy - 6); ctx.lineTo(38, cy - 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(26, cy + 6); ctx.lineTo(38, cy + 6); ctx.stroke();
    // shoulder pads
    ctx.fillStyle = C.main; ctx.strokeStyle = C.dark;
    ctx.beginPath(); ctx.arc(26, 19, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(26, 45, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // arms to weapon grip
    ctx.strokeStyle = C.main; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(28, 21); ctx.lineTo(41, 27); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(28, 43); ctx.lineTo(41, 37); ctx.stroke();
    // gloves
    ctx.fillStyle = C.gear;
    ctx.beginPath(); ctx.arc(42, 27, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(42, 37, 3.2, 0, Math.PI * 2); ctx.fill();
    // helmet / head with NVG mount
    ctx.fillStyle = C.helmet; ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.arc(34, cy, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.light;
    ctx.beginPath(); ctx.arc(32, cy - 2, 2.2, 0, Math.PI * 2); ctx.fill(); // helmet glint
    ctx.fillStyle = '#10141a';
    ctx.fillRect(38, cy - 1.5, 3, 3); // NVG mount at front
    // weapon
    if (weapon === 'm4') {
      ctx.fillStyle = '#14161a'; rr(ctx, 35, 29, 6, 6, 1);           // stock
      ctx.fillStyle = '#23272e'; rr(ctx, 39, 28, 17, 6, 1);          // body
      ctx.fillStyle = '#3a4048'; ctx.fillRect(41, 27, 13, 2);        // rail highlight
      ctx.fillStyle = '#1a1d22'; rr(ctx, 44, 34, 4, 7, 1);           // magazine
      ctx.fillStyle = '#0e1013'; ctx.fillRect(54, 29, 4, 4);         // muzzle
    } else if (weapon === 'deagle') {
      ctx.fillStyle = '#2a2e35'; rr(ctx, 39, 29, 12, 5, 1);
      ctx.fillStyle = '#4a5058'; ctx.fillRect(39, 28, 12, 2);        // slide
      ctx.fillStyle = '#1a1d22'; rr(ctx, 38, 34, 4, 6, 1);           // grip
      ctx.fillStyle = '#0e1013'; ctx.fillRect(49, 29, 3, 3);
    } else { // knife
      ctx.fillStyle = '#1a1d22'; rr(ctx, 37, 30, 6, 4, 1);           // handle
      ctx.fillStyle = '#c9ced6'; ctx.strokeStyle = '#8a9099'; ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(43, 30.5); ctx.lineTo(55, 29.5); ctx.lineTo(58, 32);
      ctx.lineTo(55, 34.5); ctx.lineTo(43, 33.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function build(scene) {
    const add = (key, canvas) => scene.textures.addCanvas(key, canvas);

    if (scene.textures.exists('soldier_blue_m4')) return;
    // soft blob shadow
    {
      const c = makeCanvas(64, 40), x = c.getContext('2d');
      const g = x.createRadialGradient(32, 20, 2, 32, 20, 26);
      g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.save(); x.translate(32, 20); x.scale(1, 0.62); x.translate(-32, -20);
      x.fillRect(0, 0, 64, 40); x.restore();
      add('shadow', c);
    }

    // radial glow (aura) — white core, tinted at use
    {
      const c = makeCanvas(128, 128), x = c.getContext('2d');
      const g = x.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      add('glow', c);
    }

    // scorch mark (explosions)
    {
      const c = makeCanvas(96, 96), x = c.getContext('2d');
      const g = x.createRadialGradient(48, 48, 4, 48, 48, 44);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.5, 'rgba(15,12,8,0.6)');
      g.addColorStop(0.8, 'rgba(30,25,15,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 96, 96);
      x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        x.beginPath(); x.moveTo(48 + Math.cos(a) * 12, 48 + Math.sin(a) * 12);
        x.lineTo(48 + Math.cos(a) * (26 + Math.random() * 16), 48 + Math.sin(a) * (26 + Math.random() * 16));
        x.stroke();
      }
      add('scorch', c);
    }

    // grenade
    {
      const c = makeCanvas(14, 14), x = c.getContext('2d');
      x.fillStyle = '#3d4a32'; x.strokeStyle = '#1c2416'; x.lineWidth = 1;
      x.beginPath(); x.arc(7, 7, 5, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = '#5a6a48'; x.beginPath(); x.arc(5.5, 5, 1.6, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#8a8f96'; x.fillRect(6, 0, 3, 3); // fuze
      add('grenade', c);
    }

    // soldiers: blue/red x m4/deagle/knife
    for (const team of ['blue', 'red']) {
      for (const weapon of ['m4', 'deagle', 'knife']) {
        const c = makeCanvas(64, 64), x = c.getContext('2d');
        drawSoldier(x, team, weapon);
        add(`soldier_${team}_${weapon}`, c);
      }
    }

    // small blood stain (droplets, drips)
    {
      const c = makeCanvas(20, 20), x = c.getContext('2d');
      x.fillStyle = 'rgba(120,12,12,0.75)';
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 4;
        x.beginPath();
        x.ellipse(10 + Math.cos(a) * d, 10 + Math.sin(a) * d, 2 + Math.random() * 3, 1.5 + Math.random() * 2.5, a, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = 'rgba(90,8,8,0.6)';
      x.beginPath(); x.ellipse(10, 10, 3, 2.5, 0, 0, Math.PI * 2); x.fill();
      add('stain', c);
    }

    // bullet hole decal
    {
      const c = makeCanvas(16, 16), x = c.getContext('2d');
      const g = x.createRadialGradient(8, 8, 1, 8, 8, 7);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.45, 'rgba(10,10,10,0.8)');
      g.addColorStop(0.7, 'rgba(60,60,55,0.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 16, 16);
      add('bullethole', c);
    }

    // blood splats (3 variants)
    for (let v = 0; v < 3; v++) {
      const c = makeCanvas(48, 48), x = c.getContext('2d');
      x.fillStyle = 'rgba(110,10,10,0.55)';
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 13;
        x.beginPath();
        x.ellipse(24 + Math.cos(a) * d, 24 + Math.sin(a) * d, 3 + Math.random() * 6, 2 + Math.random() * 5, a, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = 'rgba(140,20,20,0.4)';
      x.beginPath(); x.ellipse(24, 24, 7, 6, 0, 0, Math.PI * 2); x.fill();
      add('blood' + v, c);
    }

  }

  return { build };
})();
