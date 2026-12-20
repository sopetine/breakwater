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

  function drawSoldier(ctx, team, weapon, step = 0, lateral = false, pose = '') {
    const C = TEAM[team];
    const cy = 32; // facing +x
    for (const side of [-1,1]) {
      const x = 13 + (lateral ? side*3 : step*side*9);
      const y = cy - 4 + side * (8 + (lateral ? step*6 : 0));
      ctx.fillStyle = '#232c39';
      rr(ctx, x+2, y, 30-x, 8, 3);
      ctx.fillStyle = '#0b1019';
      rr(ctx, x-2, y, 8, 8, 2);
      ctx.fillStyle = '#475465';
      ctx.fillRect(x, y+1, 2, 5);
      ctx.fillStyle = C.dark;
      rr(ctx, x+6, y, 5, 8, 2);
    }
    // Keep feet planted while the upper body absorbs recoil or takes a breath.
    ctx.translate(pose === 'kick' ? -4 : pose === 'inhale' ? 1 : 0, step*1.6);
    if (pose === 'load' || pose === 'rack') {
      ctx.translate(30,32); ctx.rotate(pose === 'load' ? -.58 : -.28); ctx.translate(-30,-32);
    }
    // Armoured pack and buckles
    ctx.fillStyle = C.gear; ctx.strokeStyle = '#0e1521'; ctx.lineWidth = 1.5;
    rr(ctx, 15, 24, 10, 16, 3); ctx.stroke();
    ctx.fillStyle = C.light;
    ctx.fillRect(16, 27, 5, 2); ctx.fillRect(16, 35, 5, 2);
    // torso with radial shading
    const tg = ctx.createRadialGradient(26, cy - 4, 2, 30, cy, 17);
    tg.addColorStop(0, C.light); tg.addColorStop(0.45, C.main); tg.addColorStop(1, C.dark);
    ctx.fillStyle = tg;
    ctx.strokeStyle = C.light; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(30, cy, 14, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Shoulder plates move opposite the boots. The hands stay on the rifle.
    for (const side of [-1,1]) {
      const x = 26 - step*side*3, y = cy + side*(pose === 'inhale' ? 13 : 12);
      const grip = side < 0 ? (pose === 'load' ? 33 : pose === 'rack' ? 41 : 49) : 40;
      ctx.beginPath();
      ctx.moveTo(x,y); ctx.lineTo(36-step*side*2,y+side*1.5); ctx.lineTo(grip,cy+side*4);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 9; ctx.strokeStyle = '#101722'; ctx.stroke();
      ctx.lineWidth = 6; ctx.strokeStyle = C.dark; ctx.stroke();
      ctx.fillStyle = C.main; ctx.lineWidth = 1.5; ctx.strokeStyle = C.gear;
      rr(ctx,x-5,y-5,12,10,4); ctx.stroke();
      ctx.fillStyle = C.light;
      ctx.fillRect(x-2,y-4,6,2);
      ctx.fillRect(x+3,y-2,2,5);
      ctx.fillStyle = '#141d2a';
      rr(ctx,grip-4,cy+side*5-3,7,6,2);
    }
    ctx.fillStyle = '#131f2b';
    for (const y of [20,42]) {
      rr(ctx,18,y,7,4,1);
      ctx.fillStyle = '#d3bb84'; ctx.fillRect(19,y+1,4,1);
      ctx.fillStyle = '#131f2b';
    }
    // Helmet shell, headset and visor
    const shell = ctx.createRadialGradient(29,28,1,31,32,9);
    shell.addColorStop(0,C.light); shell.addColorStop(.42,C.main); shell.addColorStop(1,C.helmet);
    ctx.lineWidth = 2; ctx.strokeStyle = '#111725'; ctx.fillStyle = shell;
    ctx.beginPath(); ctx.arc(31,cy,8,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.gear;
    rr(ctx,28,21,7,4,1); rr(ctx,28,39,7,4,1);
    ctx.fillStyle = '#10141a';
    rr(ctx,35,26,5,12,2);
    ctx.fillStyle = '#b2eafa'; ctx.fillRect(36,27,2,5);
    ctx.fillStyle = '#121b2d9c';
    ctx.fillRect(27,25,2,14);
    ctx.fillStyle = '#f3e2c5'; ctx.fillRect(29,24,4,2);
    // weapon
    if (weapon === 'm4') {
      ctx.fillStyle = '#14161a'; rr(ctx, 38, 29, 6, 6, 1);           // stock
      ctx.fillStyle = '#23272e'; rr(ctx, 39, 28, 17, 6, 1);          // body
      ctx.fillStyle = '#748493'; ctx.fillRect(41, 28, 13, 1);        // rail highlight
      ctx.fillStyle = '#1a1d22'; rr(ctx, 44, 34, 4, 5, 1);           // magazine
      ctx.fillStyle = '#0e1013'; ctx.fillRect(54, 29, 6, 4);         // muzzle
    } else if (weapon === 'pump') {
      ctx.fillStyle = '#161d26'; rr(ctx,37,28,22,7,2);
      ctx.fillStyle = '#767d80'; ctx.fillRect(45,28,14,1);
      ctx.fillStyle = '#b36936'; rr(ctx,pose === 'rack' ? 40 : 46,31,9,5,1);
      ctx.fillStyle = '#ffb957'; ctx.fillRect(55,28,2,2);
    } else {
      ctx.fillStyle = '#141b20'; rr(ctx,37,28,15,7,2);
      ctx.fillRect(51,30,13,3);
      ctx.fillStyle = '#889470'; ctx.fillRect(39,32,13,3);
      ctx.fillStyle = '#182229'; rr(ctx,39,26,12,5,1);
      ctx.fillStyle = '#76d6d1'; ctx.fillRect(49,26,2,5);
      ctx.fillStyle = '#0a0f16'; ctx.fillRect(60,29,4,5);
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

    // All poses share the same pivot and physics body.
    for (const team of ['blue','red']) {
      for (const weapon of team === 'red' ? ['m4'] : ['m4','pump','sniper']) {
        const frame = (name,step,lateral) => {
          const c = makeCanvas(64,64);
          drawSoldier(c.getContext('2d'),team,weapon,step,lateral,name);
          add(`soldier_${team}_${weapon}`+(name ? '_'+name : ''),c);
        };
        for (const pose of ['','inhale','kick','rack','load']) frame(pose,0,false);
        for (const gait of ['walk','strafe']) {
          for (const step of [-3,-2,-1,1,2,3]) frame(gait+'_'+step,step/3,gait === 'strafe');
        }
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

  function stepActor(actor,dt,elapsed) {
    const dx = actor.x - (actor.stepX ?? actor.x), dy = actor.y - (actor.stepY ?? actor.y);
    actor.stepX = actor.x; actor.stepY = actor.y;
    const distance = Math.hypot(dx,dy);
    const weapon = CS.Weapons[actor.weaponSlot || 1];
    const base = `soldier_${actor.team}_${weapon.id}`;
    let key = base;
    if (distance <= 10*dt) {
      // Rendering can run faster than the physics clock.
      actor.stepIdle = (actor.stepIdle || 0) + dt;
      if (actor.stepIdle < .05 && actor.stepPose?.startsWith(base)) key = actor.stepPose;
      else if (Math.sin(elapsed*3 + actor.phase) > .35) key += '_inhale';
    } else if (distance < 32) {
      actor.stepIdle = 0;
      // One stride per 56 world units, independent of frame rate and movement speed.
      actor.stride = ((actor.stride ?? actor.phase) + distance*Math.PI/28) % (2*Math.PI);
      const step = Math.round(Math.sin(actor.stride)*3);
      const along = dx*Math.cos(actor.angle) + dy*Math.sin(actor.angle);
      const gait = Math.abs(along) < .7*distance ? 'strafe' : 'walk';
      if (step) key += `_${gait}_${step}`;
      actor.stepPose = key;
    }
    actor.kick = Math.max(0,(actor.kick || 0)-dt);
    if (actor.reloading || actor.botReloadT > 0) key = base + (Math.sin(elapsed*9)>0 ? '_rack' : '_load');
    else if (actor.kick > .076) key = base+'_kick';
    else if (!weapon.auto && actor.fireCd > .25 && actor.fireCd < weapon.interval-.24) key = base+'_rack';
    if (actor.sprite.texture.key !== key) actor.sprite.setTexture(key);
  }

  return { build, stepActor };
})();
