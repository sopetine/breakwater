/* Fixed scenery is painted once in map coordinates. Light and aim use world units. */
window.CS = window.CS || {};
CS.Port = (() => {
  function build(scene) {
    const map = CS.MAPS[scene.mapId], {width: W, height: H, walls} = map;
    const key = 'yard-' + scene.mapId;
    if (!scene.textures.exists(key)) {
      const surface = scene.textures.createCanvas(key, W, H);
      const sun = scene.textures.createCanvas('sun-'+key, W, H);
      if (scene.mapId === 'depot') paintDepot(surface.context, sun.context, map);
      else paint(surface.context, sun.context, map, scene.textures.get('concrete').getSourceImage());
      surface.refresh(); sun.refresh();
    }
    scene.add.image(0, 0, key).setOrigin(0).setDisplaySize(CS.WORLD_W, CS.WORLD_H);
    scene.sun = scene.add.image(0,0,'sun-'+key).setOrigin(0).setDisplaySize(CS.WORLD_W,CS.WORLD_H).setDepth(2);
    scene.lamps = [];
    walls.slice(4).forEach(({x,y,w,h}, i) => {
      if (i % 3 !== 1) return;
      const k = scene.mapMult;
      const lx = (x + w * .54) * k, ly = (y + h + 4) * k;
      if (CS.collidesWall(lx, ly, 2)) return;
      const r = 290 * Math.sqrt(k);
      scene.lamps.push({x:lx, y:ly, r, cold:i % 2 === 0, poly:scene.vis.computeCircle(lx,ly,r,80)});
    });
    scene.night = Number(CS.Settings.timeOfDay === 'night');
  }

  function paintDepot(c, sun, map) {
    const {width: W, height: H, walls} = map;
    let seed = 737;
    const random = () => (seed = seed*16807 % 2147483647)/2147483647;
    function box(x,y,w,h,color) {
      c.fillStyle = color;
      c.fillRect(x,y,w,h);
    }
    // The courtyard's sand, paving and worn edges use a small, warm palette.
    box(0,0,W,H,'#cead78');
    for (let i=0;i<185;i++) {
      const x = random()*W, y = random()*H;
      glow(c,x,y,50+random()*175,i%2 ? '255,232,181' : '111,68,35',.1);
    }
    for (const [left,top,width,height] of [[560,340,480,320],[520,200,240,128],[840,700,240,128],[24,398,135,175],[1440,424,136,176]]) {
      c.save();
      c.beginPath(); c.rect(left,top,width,height); c.clip();
      for (let row=0;row*32<height;row++) {
        for (let x=left-(row%2)*24;x<left+width;x+=48) {
          const y = top+row*32;
          box(x,y,48,32,'#968067');
          box(x+1,y+1,47,31,['#bba890','#b7a58d','#c2af95','#bcaa92'][Math.floor(random()*4)]);
          box(x+2,y+1,45,1,'#ffe1ac8a');
        }
      }
      c.restore();
    }
    for (const site of map.sites) {
      c.save();
      c.translate(site.x,site.y);
      c.rotate(-.12);
      c.font='bold 74px monospace';
      c.textAlign='center';
      c.fillStyle='#a13820cc'; c.fillText(site.label,0,24);
      c.strokeStyle='#a13820a0'; c.lineWidth=4; c.setLineDash([20,7,52,3]);
      c.beginPath(); c.ellipse(0,0,55,47,0,0,Math.PI*2); c.stroke();
      c.restore();
    }
    for (let i=0;i<40000;i++) {
      box(random()*W,random()*H,1+Math.floor(random()*4),2,i%2?'#ffedb92d':'#66442b1d');
    }
    for (const [i,{x,y,w,h}] of walls.entries()) {
      const crate = Math.max(w,h) < 100;
      const d = crate ? 14 : 30;
      if (i>=4) {
        for (let j=0;j<60;j++) {
          const px=x-6+random()*(w+12),py=y-6+random()*(h+12);
          box(px,py,2+random()*4,2,'#51352654');
        }
        c.save(); c.shadowColor='#402814aa'; c.shadowBlur=9;
        box(x,y,w,h,'#3a281d'); c.restore();
      }
      sun.beginPath(); sun.moveTo(x,y); sun.lineTo(x+w,y); sun.lineTo(x+w+d,y+d*.7);
      sun.lineTo(x+w+d,y+h+d*.7); sun.lineTo(x+d,y+h+d*.7); sun.lineTo(x,y+h);
      sun.fillStyle='#382d297a'; sun.fill();
      box(x,y,w,h,'#39281d');
      if (crate) {
        box(x+2,y+2,w-4,h-4,'#996036');
        for (let j=6;j<w-6;j+=9) {
          box(x+j,y+5,Math.min(w-5-j,8),h-12,random()>.5?'#b87b43':'#b1753c');
          box(x+j,y+6,1,h-13,'#ffd69296');
        }
        for (const [width,color] of [[7,'#593517'],[4,'#d29a55']]) {
          c.strokeStyle=color; c.lineWidth=width;
          c.beginPath(); c.moveTo(x+4,y+4); c.lineTo(x+w-4,y+h-4);
          c.moveTo(x+w-4,y+4); c.lineTo(x+4,y+h-4); c.stroke();
        }
        for (const dx of [2,w-8]) for (const dy of [2,h-8]) {
          box(x+dx,y+dy,6,6,'#4c4135'); box(x+dx+2,y+dy+2,2,2,'#baa882');
        }
      } else {
        box(x+1,y+1,w-2,h-2,'#644736');
        box(x+2,y+1,w-5,h-6,'#a07a53');
        box(x+2,y+1,w-5,2,'#ffe3a7');
        box(x+2,y+1,2,h-6,'#dcb479');
        box(x+4,y+4,w-9,h-11,'#70543b');
        for (let k=0;k<Math.max(w,h)-9;k+=32) {
          const dx=w>h?k:0,dy=w>h?0:k;
          const bw=w>h?Math.min(w-9-k,31):w-9, bh=w>h?h-11:Math.min(h-11-k,31);
          box(x+5+dx,y+4+dy,bw,bh,random()>.5?'#ad875b':'#b89163');
          box(x+5+dx,y+4+dy,bw,1,'#e3bd85');
        }
      }
      for (let j=0;j<w*h/26;j++) {
        box(x+random()*(w-4),y+random()*(h-2),2+random()*2,2,j%2?'#ffedc32f':'#38231834');
      }
    }
    for (const w of walls) sun.clearRect(w.x,w.y,w.w,w.h);
  }

  function paint(c, sun, map, concrete) {
    const {width: W, height: H, walls} = map;
    let seed = 291;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    function rect(x,y,w,h,color) {
      c.fillStyle = color;
      c.fillRect(x,y,w,h);
    }
    const edge = walls[0].h;
    rect(0,0,W,H,'#194453');
    for (let i=0; i<27000; i++) {
      rect(rand()*W,rand()*H,rand()*38,rand()*3,rand()>.5?'#9ddedc30':'#011b2e56');
    }
    c.save();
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
    // Layered projection softens the distant edge of the cast shadow.
    for(const {x,y,w,h} of walls.slice(4)) {
      const d = Math.min(58,Math.min(w,h)*.67);
      c.strokeStyle='#fff2bc70'; c.lineWidth=2; c.strokeRect(x-10,y-10,w+20,h+20);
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
    for(const [i,{x,y,w,h}] of walls.slice(4).entries()) {
      c.save();
      c.translate(x,y);
      let a=w,b=h;
      if(h>w) { c.translate(w,0); c.rotate(Math.PI/2); a=h;b=w; }
      rect(0,0,a,b,'#262c2c');
      rect(2,2,a-4,b-4,['#984a35','#406671','#9e753e','#425e59','#656b70','#325266'][i%6]);
      const ramp=c.createLinearGradient(0,0,0,b);
      ramp.addColorStop(0,'#fff3c941'); ramp.addColorStop(.55,'#ffdbb10a'); ramp.addColorStop(1,'#0b182350');
      rect(3,3,a-6,b-6,ramp);
      if (a/b > 1.55) {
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

  // The overlay itself is the visibility mask. No resampling across corners.
  function light(s,dt) {
    const ctx = s.octx, p = s.player;
    const sx = Math.round(s.camera.scrollX), sy = Math.round(s.camera.scrollY);
    const W = CS.VIEW_W, H = CS.VIEW_H;
    s.night += (Number(CS.Settings.timeOfDay === 'night') - s.night) * (1 - Math.exp(-5*dt));
    const n = s.night;
    s.sun.setAlpha(1-.89*n);
    ctx.setTransform(1,0,0,1,-sx,-sy);
    ctx.globalCompositeOperation = 'copy';
    ctx.fillStyle = 'rgba(6,14,26,' + s.darkAlpha + ')';
    ctx.fillRect(sx,sy,W,H);
    // One union per visibility level so overlapping allies can't imitate direct sight.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    for (const poly of s.allyPolys) s.appendPolygon(ctx,poly,0,0);
    ctx.fillStyle = '#000';
    ctx.globalAlpha = .53;
    ctx.fill();
    ctx.globalAlpha = 1;
    s.polygonPath(ctx,s.vis.polygon,p.x,p.y);
    if (s.flashPoly) s.appendPolygon(ctx,s.flashPoly,p.x,p.y);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Keep occluder tops readable even when both sides are in fog.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,.37)';
    ctx.beginPath();
    for (const w of CS.Walls) ctx.rect(w.x,w.y,w.w,w.h);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    s.clipVisible(ctx);
    if (n > .01) {
      ctx.fillStyle = 'rgba(7,27,61,' + n * (.15+.31*CS.Settings.darkness) + ')';
      ctx.fillRect(sx,sy,W,H);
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
    // A short falloff within the visible field preserves a hard silhouette at cover.
    ctx.save();
    s.polygonPath(ctx,s.vis.polygon,p.x,p.y);
    ctx.clip();
    const depth = ctx.createRadialGradient(p.x,p.y,105,p.x,p.y,s.vis.coneRange);
    depth.addColorStop(0,'rgba(14,25,38,0)');
    depth.addColorStop(1,'rgba(14,25,38,'+(.11+.15*n)+')');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = depth;
    ctx.fillRect(sx,sy,W,H);
    ctx.restore();
    ctx.globalCompositeOperation = 'destination-out';
    for (const actor of s.bots) {
      if (actor.alive && actor.sprite.visible) glow(ctx,actor.x,actor.y,31,'0,0,0',.69);
    }
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx,sx+215+Math.sin(s.elapsed*.13)*92,sy+55,850,'255,188,100',.12*(1-n));
    for (const b of s.blasts) {
      ctx.save();
      s.polygonPath(ctx,s.vis.computeCircle(b.x,b.y,230,64),b.x,b.y);
      ctx.clip();
      glow(ctx,b.x,b.y,230,'255,156,53',.45*b.t/b.max);
      ctx.restore();
    }
    ctx.restore();
  }

  // Project shot dispersion onto fixed screen axes. Each arm starts one
  // standard deviation out, with a minimum gap for close targets.
  function gaps(a,scale) {
    const c = Math.cos(a.baseAngle), s = Math.sin(a.baseAngle);
    return {
      x: Math.max(4/scale, Math.hypot(a.dispA*c,a.dispP*s)/3),
      y: Math.max(4/scale, Math.hypot(a.dispA*s,a.dispP*c)/3),
    };
  }

  function aim(s) {
    const ctx = s.octx, p = s.player, w = CS.Weapons[p.weaponSlot];
    const scale = CS.Input.pxPerUnit || 1;
    const a = s.getAimPoint();
    const point = s.targeting ? s.getGrenadeTarget() : {x:a.tx, y:a.ty};
    const gap = s.targeting ? {x:7/scale,y:7/scale} : gaps(a,scale);
    let color = '#85ff7a';
    ctx.save();
    if (s.targeting) {
      color = '#ffbf44';
      glow(ctx,point.x,point.y,95,'255,134,24',.55);
    } else if (!w.melee) {
      const muzzle = s.muzzlePoint(p,w);
      const dx = a.tx - muzzle.x, dy = a.ty - muzzle.y;
      const hit = CS.rayWall(muzzle.x,muzzle.y,Math.atan2(dy,dx),Math.hypot(dx,dy));
      if (hit.wall) {
        color = '#ffc254';
        ctx.fillStyle = '#261906';
        ctx.fillRect(hit.x-3/scale,hit.y-3/scale,6/scale,6/scale);
        ctx.fillStyle = color;
        ctx.fillRect(hit.x-2/scale,hit.y-2/scale,4/scale,4/scale);
      }
    }
    if (p.reloading) color = '#cdd3da';
    if (s.hitmarkerT > 0) color = '#ff5c4a';
    ctx.translate(Math.round(point.x),Math.round(point.y));
    ctx.scale(1/scale,1/scale);
    const x = Math.round(gap.x*scale), y = Math.round(gap.y*scale);
    ctx.beginPath();
    ctx.moveTo(-x-7,0); ctx.lineTo(-x,0);
    ctx.moveTo(x,0); ctx.lineTo(x+7,0);
    ctx.moveTo(0,-y-7); ctx.lineTo(0,-y);
    ctx.moveTo(0,y); ctx.lineTo(0,y+7);
    ctx.lineCap = 'square';
    ctx.strokeStyle = '#06100feb'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#06100f'; ctx.fillRect(-2,-2,4,4);
    ctx.fillStyle = color; ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  return {build,light,aim,gaps};
})();
