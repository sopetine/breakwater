/* Fixed scenery is painted once in map coordinates. Light and aim use world units. */
window.CS = window.CS || {};
CS.Port = (() => {
  function build(scene) {
    const map = CS.MAPS[scene.mapId], {width: W, height: H, walls} = map;
    const key = 'yard-' + scene.mapId;
    if (!scene.textures.exists(key)) {
      const surface = scene.textures.createCanvas(key, W, H);
      const sun = scene.textures.createCanvas('sun-'+key, W, H);
      paint(surface.context, sun.context, map, scene.textures.get('concrete').getSourceImage());
      surface.refresh(); sun.refresh();
    }
    scene.add.image(0, 0, key).setOrigin(0).setDisplaySize(CS.WORLD_W, CS.WORLD_H);
    scene.sun = scene.add.image(0,0,'sun-'+key).setOrigin(0).setDisplaySize(CS.WORLD_W,CS.WORLD_H).setDepth(2).setAlpha(0);
    const enemy = document.createElement('canvas');
    enemy.width = enemy.height = 112;
    scene.enemyLayer = enemy.getContext('2d');
    const lens = document.createElement('canvas');
    lens.width = lens.height = 356;
    scene.lens = lens.getContext('2d');
    scene.lamps = [];
    const lamps = map.lamps || walls.slice(4).filter((w,i) => i%3 === 1)
      .map(({x,y,w,h}) => [x+w*.54,y+h+4]);
    lamps.forEach(([x,y],i) => {
      const k = scene.mapMult;
      const lx = x*k, ly = y*k;
      if (CS.collidesWall(lx, ly, 2)) return;
      const r = 290 * Math.sqrt(k);
      scene.lamps.push({x:lx, y:ly, r, cold:i % 2 === 1, poly:scene.vis.computeCircle(lx,ly,r,80)});
    });
    scene.night = Number(CS.Settings.timeOfDay === 'night');
  }

  function dustGround(c,map,rect,rand) {
    const {width: W,height: H} = map;
    // Sand, offset limestone paving, and the worn road through Long.
    rect(0,0,W,H,'#e4bb80');
    for (const [x,y,w,h] of [[640,312,512,176],[384,432,392,240],[640,672,128,184],
        [1320,1184,88,352],[784,1520,112,368]]) {
      rect(x,y,w,h,'#b79970');
      for (let j=0;j<h;j+=16) for (let k=(j%32 ? -15 : 0);k<w;k+=30) {
        const l=Math.max(0,k), r=Math.min(w,k+30);
        rect(x+l,y+j,r-l-1,15,['#e7ce9e','#d8bb8b','#ebd1a4','#dec093'][Math.floor(rand()*4)]);
      }
    }
    for (const [x,y,w,h] of [[1152,160,128,1536],[544,544,608,120],[768,1184,420,128],
        [256,896,128,672],[64,2016,640,128],[784,1312,112,208]]) {
      rect(x,y,w,h,'#9c714b72');
      for (const t of [6,28,72,101]) {
        if (h>w) rect(x+t,y,4,h,'#75412718');
        else rect(x,y+t,w,4,'#75412718');
      }
    }
    for (let j=0;j<8;j++) {
      rect(640,800+8*j,64,7,'#fae7bed4');
      rect(640,805+8*j,64,3,'#65391f94');
    }
    const site=map.sites[0];
    c.save();
    c.translate(site.x,site.y-18);
    c.rotate(-.09);
    c.strokeStyle=c.fillStyle='#ac321ad9';
    c.lineWidth=4;
    c.beginPath(); c.ellipse(0,0,29,30,.05,0,Math.PI*2); c.stroke();
    c.font='900 51px Arial'; c.fillText(site.label,-18,18);
    c.restore();
    for (const [x,y,angle] of [[835,388,0],[884,604,0],[1207,849,-1.57],[689,940,-1.57],
        [540,1496,0],[1192,1252,-1.57]]) {
      c.save(); c.translate(x,y); c.rotate(angle);
      c.fillStyle=c.strokeStyle='#a43a24b8'; c.lineWidth=5;
      c.font='900 36px Arial'; c.fillText('A',-36,12);
      c.beginPath(); c.moveTo(0,0); c.lineTo(38,0); c.moveTo(24,-13); c.lineTo(38,0); c.lineTo(24,13); c.stroke();
      c.restore();
    }
  }

  function roof(c,rect,rand,a,b,i,kind) {
    rect(0,0,a,b,'#492e23');
    if (kind === 'door') {
      rect(1,1,a-2,b-2,'#865539');
      for (let x=4;x<a;x+=6) rect(x,1,1,b-2,'#c99462');
      for (const x of [3,a-6]) rect(x,0,3,b,'#453b30');
      return;
    }
    rect(2,2,a-4,b-4,'#ebd0a1');
    for (let x=12;x<a-3;x+=20) rect(x,2,1,b-4,'#7e574782');
    if (b<22) return;
    rect(8,8,a-16,b-16,'#765543');
    rect(11,12,a-20,b-21,['#cf976d','#c4905e','#e1b780','#c7ac85','#cb956f'][i%5]);
    rect(10,10,a-18,4,'#67432e96');
    rect(10,10,5,b-18,'#67432e87');
    for(let x=28;x<a-43 && b>52;x+=100+Math.floor(rand()*120)){
      // Roof vents, shade cloth and water tanks
      const y=17+Math.floor(rand()*Math.min(70,b-49));
      if (rand()<.45 && b>77 && x+70<a) {
        rect(x,y,55,28, i%2 ? '#b44e30' : '#388583');
        for(let k=4;k<55;k+=10) rect(x+k,y,4,28,'#ffe0a8b3');
        rect(x,y+25,55,3,'#49353392');
      } else if (rand()<.5) {
        rect(x,y,26,20,'#eddcbb');
        for(let k=3;k<24;k+=3) rect(x+k,y+3,2,14,'#686456');
      } else {
        for(const [dx,dy,r,col] of [[0,0,12,'#514437'],[0,0,10,'#b29772'],[-1,-1,8,'#518185'],[-3,-3,3,'#87aeaa']]){
          c.fillStyle=col;c.beginPath();c.arc(x+11+dx,y+11+dy,r,0,Math.PI*2);c.fill();
        }
      }
    }
  }

  function quayGround(c,map,concrete,rect,rand) {
    const {width: W, height: H, walls} = map;
    const edge = walls[0].h;
    rect(0,0,W,H,'#194453');
    for (let i=0; i<27000; i++) {
      rect(rand()*W,rand()*H,rand()*38,rand()*3,rand()>.5?'#9ddedc30':'#011b2e56');
    }
    c.beginPath(); c.rect(edge-12,edge-12,W-2*edge+24,H-2*edge+24); c.clip();
    for (let x=0; x<W; x+=860) for (let y=0; y<H; y+=860) c.drawImage(concrete,x,y,860,860);
    rect(0,0,W,H,'#56463326');
    // Rails, loading lanes and worn painted bays
    for (const y of [edge+45,H-edge-45]) {
      for (const dy of [-20,20]) {
        rect(0,y+dy,W,6,'#241e1a73');
        rect(0,y+dy+2,W,2,'#e9dbc499');
      }
      for (let x=0;x<W;x+=19) rect(x,y-24,4,53,'#37291738');
    }
    for (const x of [W*.31,W*.74]) {
      rect(x,0,4,H,'#fff1bc7a');
      for (let y=0;y<H;y+=80) rect(x+58,y,4,40,'#fff1bc90');
    }
    for(const {x,y,label} of map.sites) {
      c.strokeStyle='#fff4c89c'; c.lineWidth=4; c.strokeRect(x-65,y-56,130,112);
      c.font='900 82px Arial'; c.fillStyle='#fff8d0ad'; c.fillText(label,x-30,y+29);
      for(let i=0;i<9;i++) rect(x-64+i*15,y+60,8,9,'#efa035bc');
    }
  }

  function paint(c, sun, map, concrete) {
    const {width: W, height: H, walls} = map;
    let seed = 291;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    function rect(x,y,w,h,color) {
      c.fillStyle = color;
      c.fillRect(x,y,w,h);
    }
    const dust = map === CS.MAPS.dust;
    const objects = dust ? walls : walls.slice(4);
    const edge = walls[0].h;
    if (dust) dustGround(c,map,rect,rand);
    else { c.save(); quayGround(c,map,concrete,rect,rand); }
    // Layered projection softens the distant edge of the cast shadow.
    for(const {x,y,w,h} of objects) {
      const d = Math.min(58,Math.min(w,h)*.67);
      if (!dust) { c.strokeStyle='#fff2bc70'; c.lineWidth=2; c.strokeRect(x-10,y-10,w+20,h+20); }
      c.save();
      c.shadowColor='#12151cda'; c.shadowBlur=16;
      rect(x,y,w,h,'#28211f');
      c.restore();
      for(let i=-3;i<=3;i++){
        const dx=d+i*1.8,dy=d*.73-i*1.2;
        sun.fillStyle='#101d3223';
        sun.beginPath(); sun.moveTo(x,y); sun.lineTo(x+w,y); sun.lineTo(x+w+dx,y+dy);
        sun.lineTo(x+w+dx,y+h+dy); sun.lineTo(x+dx,y+h+dy); sun.lineTo(x,y+h); sun.fill();
      }
    }
    for (const wall of walls) sun.clearRect(wall.x,wall.y,wall.w,wall.h);
    for(const [i,{x,y,w,h,kind}] of objects.entries()) {
      c.save();
      c.translate(x,y);
      let a=w,b=h;
      if(h>w) { c.translate(w,0); c.rotate(Math.PI/2); a=h;b=w; }
      if (dust && kind !== 'box') {
        roof(c,rect,rand,a,b,i,kind);
        c.restore();
        continue;
      }
      rect(0,0,a,b,'#262c2c');
      rect(2,2,a-4,b-4,['#984a35','#406671','#9e753e','#425e59','#656b70','#325266'][i%6]);
      const ramp=c.createLinearGradient(0,0,0,b);
      ramp.addColorStop(0,'#fff3c941'); ramp.addColorStop(.55,'#ffdbb10a'); ramp.addColorStop(1,'#0b182350');
      rect(3,3,a-6,b-6,ramp);
      if (!dust && a/b > 1.55) {
        for(let u=10;u<a-9;u+=9) {
          rect(u,7,4,b-14,'#090d1652'); rect(u+4,7,1,b-14,'#fff3cd6a');
        }
        if (a>150 && b>44) {
          rect(17,12,73,18,'#10202bc2'); c.font='bold 11px monospace'; c.fillStyle='#eee6d4';
          c.fillText('BW  '+(62410+i),23,25);
          for(let k=0;k<5;k++) rect(a-37+5*k,b-17,3,7,'#ffbd52');
        }
      } else {
        for(let u=6;u<a-5;u+=10) rect(u,5,8,b-10,'#bc8e5c');
        c.strokeStyle='#65442c'; c.lineWidth=7;
        c.beginPath(); c.moveTo(5,5); c.lineTo(a-5,b-5); c.moveTo(a-5,5); c.lineTo(5,b-5); c.stroke();
        c.lineWidth=3;c.strokeStyle='#d1ab76';c.stroke();
      }
      rect(1,1,a-2,2,'#fbeacaad');rect(1,b-5,a-2,4,'#08111b94');
      for(const u of [2,a-8]) for(const v of [2,b-8]) {
        rect(u,v,6,6,'#b7afa0'); rect(u+1,v+1,4,4,'#242529');
      }
      for(let j=0;j<a*b/37;j++) rect(rand()*a,rand()*b,rand()*5,rand()*2,rand()>.4?'#371c1466':'#ffe5b446');
      c.restore();
    }
    if (dust) {
      c.save();
      c.globalCompositeOperation='overlay';
      c.globalAlpha=.78;
      for(let x=0;x<W;x+=690) for(let y=0;y<H;y+=690) c.drawImage(concrete,x,y,690,690);
      c.restore();
      for(let i=0;i<58000;i++) rect(rand()*W,rand()*H,rand()*3,rand()*2,rand()>.5?'#562c1042':'#fff3da60');
      return;
    }
    for(let i=0;i<4;i++){
      const len=i%2?H:W;
      rect(0,edge-12,len,14,'#323231');
      for(let x=0;x<len;x+=24) {
        rect(x,edge-10,12,9,'#efb248');
        if(x%192===0) {rect(x,edge-18,23,19,'#262725');rect(x+3,edge-18,16,4,'#7f7b6a');}
      }
      c.translate(len,0); c.rotate(Math.PI/2);
    }
    c.restore();
  }

  function glow(ctx,x,y,r,rgb,power) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    for(const [k,a] of [[0,1],[.22,.76],[.6,.25],[1,0]]) g.addColorStop(k,'rgba('+rgb+','+power*a+')');
    ctx.fillStyle=g;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }

  function drawFog(s, sx, sy) {
    const fog = s.fog;
    const shade = '#060e1a';
    fog.setTransform(1,0,0,1,-sx,-sy);
    fog.globalCompositeOperation = 'copy';
    fog.fillStyle = shade;
    fog.fillRect(sx,sy,CS.VIEW_W,CS.VIEW_H);
    function reveal(vis) {
      s.polygonPath(fog,vis.polygon,vis.origin.x,vis.origin.y);
      fog.save();
      fog.translate(vis.origin.x,vis.origin.y);
      fog.rotate(vis.angle);
      fog.fillStyle = vis.falloff(fog);
      fog.fill();
      fog.restore();
    }
    // Fade within each raycast polygon. Nothing is blurred through a wall.
    fog.globalCompositeOperation = 'destination-out';
    if (!s.player.scoping) for (const a of s.bots) if (a.team === s.player.team && a.alive && a.vis) reveal(a.vis);
    // Keep even overlapping teammate views dimmer than direct sight.
    fog.globalCompositeOperation = 'source-over';
    fog.fillStyle = 'rgba(6,14,26,.47)';
    fog.fillRect(sx,sy,CS.VIEW_W,CS.VIEW_H);
    fog.globalCompositeOperation = 'destination-out';
    reveal(s.vis);
    // At an occluding corner, soften only the lit side of the ray. The
    // penumbra widens with distance from the corner, never through cover.
    fog.save();
    s.polygonPath(fog,s.vis.polygon,s.player.x,s.player.y);
    fog.clip();
    fog.globalCompositeOperation = 'source-over';
    const poly = s.vis.polygon;
    for (let i=0;i<poly.length;i++) {
      const a=poly[i], b=poly[(i+1)%poly.length];
      const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
      if (len<80) continue;
      const width=Math.min(16,len*.024);
      const u=-dy/len*width, v=dx/len*width;
      const edge=fog.createLinearGradient(a.x,a.y,a.x+u,a.y+v);
      edge.addColorStop(0,'#0b1b2c88'); edge.addColorStop(1,'#0b1b2c00');
      const closer=(a.x-s.player.x)*dx+(a.y-s.player.y)*dy > 0;
      fog.fillStyle=edge;
      fog.beginPath(); fog.moveTo(a.x,a.y); fog.lineTo(b.x,b.y);
      fog.lineTo(closer?b.x+u:a.x+u,closer?b.y+v:a.y+v); fog.fill();
    }
    fog.restore();
    // Make the tops of obstacles readable without revealing ground behind them.
    fog.fillStyle = 'rgba(0,0,0,.37)';
    fog.beginPath();
    for (const w of CS.Walls) fog.rect(w.x,w.y,w.w,w.h);
    fog.fill();
    const ctx = s.octx;
    ctx.globalAlpha = s.darkAlpha;
    ctx.drawImage(fog.canvas,sx,sy);
    ctx.globalAlpha = 1;
  }

  // The caller clips to the exact wall silhouettes. Use the fog alpha for
  // peripheral falloff independently of how dark the scenery is set to be.
  function drawEnemy(s,actor,sx,sy) {
    const c = s.enemyLayer, fog = s.fog.canvas;
    const x = Math.round(actor.x), y = Math.round(actor.y);
    const u = x-sx, v = y-sy, size = c.canvas.width, r = size/2;
    if (u < -r || v < -r || u >= fog.width+r || v >= fog.height+r) return;
    c.clearRect(0,0,size,size);
    // A weapon poking around a corner must not reveal a name, glow or shadow.
    if (u >= 4 && v >= 4 && u < fog.width-4 && v < fog.height-4) {
      if (s.night > .01) {
        c.globalAlpha = s.night;
        c.drawImage(actor.shadow.texture.getSourceImage(),r+9-40,r+7-25,80,50);
        c.globalAlpha = 1;
      }
      if (actor.elite) glow(c,r,r,46,'255,217,112',.32+.12*Math.sin(s.elapsed*4+actor.phase));
      s.drawIdentifier(c,actor,r,r);
      c.globalCompositeOperation = 'destination-out';
      c.drawImage(fog,u-4,v-4,8,8,0,0,size,size);
      c.globalCompositeOperation = 'source-over';
    }
    c.save();
    c.translate(r,r);
    c.rotate(actor.angle);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = actor.sprite.alpha;
    c.drawImage(actor.sprite.texture.getSourceImage(),-32,-32);
    c.restore();
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(fog,u-r,v-r,size,size,0,0,size,size);
    c.globalCompositeOperation = 'source-over';
    s.octx.drawImage(c.canvas,x-r,y-r);
  }

  function light(s,dt) {
    const ctx = s.octx, p = s.player;
    const sx = Math.round(s.camera.scrollX), sy = Math.round(s.camera.scrollY);
    const W = CS.VIEW_W, H = CS.VIEW_H;
    s.night += (Number(CS.Settings.timeOfDay === 'night') - s.night) * (1 - Math.exp(-5*dt));
    const n = s.night;
    // Keep the faint night shadows separate from line-of-sight darkness.
    const shade = n > .01 ? n : 0;
    s.sun.setAlpha(.11*shade);
    p.shadow.setAlpha(shade);
    for (const bot of s.bots) if (bot.team === p.team) bot.shadow.setAlpha(shade);
    ctx.setTransform(1,0,0,1,-sx,-sy);
    ctx.clearRect(sx,sy,W,H);
    ctx.save();
    // Blend the distant haze into the ambient pass so the full screen
    // only needs one gradient. Night lamps clear this tint locally.
    const haze = ctx.createRadialGradient(p.x,p.y,185,p.x,p.y,960);
    const tint = n * (.15+.31*CS.Settings.darkness);
    haze.addColorStop(0,`rgba(7,27,61,${tint})`);
    haze.addColorStop(1,`rgba(${242-194*n},${206-130*n},${152-35*n},${tint+.12})`);
    ctx.fillStyle = haze;
    ctx.fillRect(sx,sy,W,H);
    if (n > .01) {
      ctx.globalCompositeOperation = 'destination-out';
      glow(ctx,p.x,p.y,235,'0,0,0',.85*n);
      for (const l of s.lamps) {
        if (l.x<sx-l.r || l.x>sx+W+l.r || l.y<sy-l.r || l.y>sy+H+l.r) continue;
        ctx.save();
        s.polygonPath(ctx,l.poly,l.x,l.y);
        ctx.clip();
        glow(ctx,l.x,l.y,l.r,'0,0,0',.88*n);
        ctx.globalCompositeOperation = 'lighter';
        const color = l.cold ? '120,198,247' : '255,155,51';
        glow(ctx,l.x,l.y,l.r,color,.24*n);
        glow(ctx,l.x,l.y,40,color,.65*n);
        ctx.fillStyle = 'rgba(255,240,185,'+n+')';
        ctx.fillRect(l.x-9,l.y-3,18,4);
        ctx.restore();
      }
    }
    ctx.restore();
    drawFog(s,sx,sy);
    ctx.save();
    s.clipVisible(ctx);
    ctx.globalCompositeOperation = 'destination-out';
    for (const actor of s.bots) {
      if (actor.alive && actor.team === p.team) glow(ctx,actor.x,actor.y,31,'0,0,0',.69);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const actor of s.bots) {
      if (actor.alive && actor.team !== p.team) drawEnemy(s,actor,sx,sy);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const b of s.blasts) {
      ctx.save();
      s.polygonPath(ctx,s.vis.computeCircle(b.x,b.y,230,64),b.x,b.y);
      ctx.clip();
      glow(ctx,b.x,b.y,230,'255,156,53',.45*b.t/b.max);
      ctx.restore();
    }
    ctx.restore();
  }

  // Draw a short exposure along the actual path, tapered toward the tail.
  function gunfire(s,dt) {
    const ctx = s.octx;
    for (const b of s.bullets) {
      if (!s.pointVisible(b.x,b.y) && !s.pointVisible(b.px,b.py)) continue;
      const pellet = b.weapon === 'pump';
      const tail = ctx.createLinearGradient(b.px,b.py,b.x,b.y);
      tail.addColorStop(0,'#dd782000');
      tail.addColorStop(.65,'#f9ac4290');
      tail.addColorStop(1,'#fff8d7ff');
      ctx.strokeStyle = tail;
      ctx.beginPath(); ctx.moveTo(b.px,b.py); ctx.lineTo(b.x,b.y);
      ctx.globalAlpha = pellet ? .08 : .13+.09*s.night;
      ctx.lineWidth = pellet ? 3 : 5; ctx.stroke();
      ctx.globalAlpha = pellet ? .64 : .96;
      ctx.lineWidth = pellet ? .94 : b.weapon === 'sniper' ? 2.1 : 1.45;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (!pellet) glow(ctx,b.x,b.y,9,'255,194,100',.46);
    }
    for (let i=s.flashes.length-1;i>=0;i--) {
      const f=s.flashes[i], t=f.t/f.max;
      f.t-=dt;
      if (f.t<=0) s.flashes.splice(i,1);
      if (!s.pointVisible(f.x,f.y)) continue;
      const power = f.weapon === 'pump' ? 1.28 : f.weapon === 'sniper' ? 1.48 : 1;
      const r = 192*power;
      // Both the flash and its reflected light stop at cover.
      ctx.save();
      f.poly ||= s.vis.computeCircle(f.x,f.y,r,48);
      s.polygonPath(ctx,f.poly,f.x,f.y);
      ctx.clip();
      ctx.translate(f.x,f.y); ctx.rotate(f.angle);
      glow(ctx,22,0,r,'255,143,52',(.21+.26*s.night)*t*t);
      glow(ctx,12,0,40*power,'255,183,74',.56*t);
      ctx.scale(power*t,power*t);
      ctx.scale(1,.32);
      glow(ctx,19,0,27,'255,150,27',.77);
      glow(ctx,12,0,16,'255,248,207',1);
      ctx.rotate(.9);
      ctx.scale(.25,1);
      glow(ctx,20,-3,21,'255,180,77',.58);
      ctx.restore();
    }
  }

  // Composite the finished view, including cover, before enlarging it.
  function scope(s,a) {
    const ctx = s.octx, lens = s.lens;
    const x = a.tx, y = a.ty, focus = s.player.focus;
    const zoom = 1+focus, r = lens.canvas.width/2, sample = r/zoom;
    const u = x-Math.round(s.camera.scrollX), v = y-Math.round(s.camera.scrollY);
    lens.fillStyle = '#020508';
    lens.fillRect(0,0,2*r,2*r);
    for (const source of [CS.game.canvas,ctx.canvas]) {
      lens.drawImage(source,u-sample,v-sample,2*sample,2*sample,0,0,2*r,2*r);
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.globalAlpha = Math.min(1,focus*4);
    ctx.fillStyle = '#020508';
    ctx.fillRect(-u,-v,CS.VIEW_W,CS.VIEW_H);
    ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.clip();
    ctx.drawImage(lens.canvas,-r,-r);
    const rim = ctx.createRadialGradient(0,0,r*.45,0,0,r);
    rim.addColorStop(0,'#76d6cc09'); rim.addColorStop(.76,'#00132136');
    rim.addColorStop(.94,'#071722bb'); rim.addColorStop(1,'#000000');
    ctx.fillStyle = rim; ctx.fillRect(-r,-r,2*r,2*r);
    ctx.strokeStyle = '#020a10ed'; ctx.lineWidth = 2;
    for (let i=0;i<4;i++) {
      ctx.rotate(Math.PI/2);
      ctx.beginPath(); ctx.moveTo(11,0); ctx.lineTo(r,0);
      for(let k=28;k<105;k+=18) {
        ctx.moveTo(k,-4); ctx.lineTo(k,4);
      }
      ctx.stroke();
      ctx.fillStyle = '#08121e'; ctx.fillRect(106,-3,r-106,6);
    }
    ctx.strokeStyle = focus === 1 && !s.player.fireCd && s.currentSpread()<.004 ? '#87f4c5' : '#f3be72';
    ctx.beginPath(); ctx.arc(0,0,r-8,-Math.PI/2,Math.PI*(2*focus-.5)); ctx.stroke();
    ctx.restore();
    return zoom;
  }

  function aim(s) {
    const ctx = s.octx, p = s.player, w = CS.Weapons[p.weaponSlot];
    const scale = CS.Input.pxPerUnit || 1;
    const a = s.getAimPoint();
    const zoom = p.scoping ? scope(s,a) : 1;
    const point = s.targeting ? s.getGrenadeTarget() : {x:a.tx, y:a.ty};
    let color = '#85ff7a';
    ctx.save();
    if (s.targeting) {
      color = '#ffbf44';
      glow(ctx,point.x,point.y,95,'255,134,24',.55);
    } else {
      const muzzle = s.muzzlePoint(p,w);
      const dx = a.tx - muzzle.x, dy = a.ty - muzzle.y;
      const hit = CS.rayWall(muzzle.x,muzzle.y,Math.atan2(dy,dx),Math.hypot(dx,dy));
      if (hit.wall) {
        color = '#ffc254';
        ctx.save();
        if (p.scoping) {
          ctx.beginPath(); ctx.arc(a.tx,a.ty,178,0,Math.PI*2); ctx.clip();
          ctx.translate((hit.x-a.tx)*(zoom-1),(hit.y-a.ty)*(zoom-1));
        }
        ctx.fillStyle = '#261906';
        ctx.fillRect(hit.x-3/scale,hit.y-3/scale,6/scale,6/scale);
        ctx.fillStyle = color;
        ctx.fillRect(hit.x-2/scale,hit.y-2/scale,4/scale,4/scale);
        ctx.restore();
      }
    }
    if (p.reloading) color = '#cdd3da';
    if (s.hitmarkerT > 0) color = '#ff5c4a';
    if (p.scoping) {
      ctx.beginPath(); ctx.arc(point.x,point.y,178,0,Math.PI*2); ctx.clip();
    }
    ctx.translate(Math.round(point.x),Math.round(point.y));
    ctx.scale(1/scale,1/scale);
    // Scatter has a standard deviation of 1/3 along each shot axis.
    const rx = s.targeting ? 95*scale : Math.max(p.scoping?3:7,a.dispA*scale*zoom*2/3);
    const ry = s.targeting ? rx : Math.max(p.scoping?4:10,a.dispP*scale*zoom*2/3);
    ctx.beginPath();
    ctx.ellipse(0,0,rx,ry,a.baseAngle,0,Math.PI*2);
    ctx.fillStyle = color + '16'; ctx.fill();
    ctx.strokeStyle = '#06100fd9'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(0,0,2,0,Math.PI*2);
    ctx.strokeStyle = '#06100f'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }
  return {build,light,gunfire,aim};
})();
