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
    scene.sun = scene.add.image(0,0,'sun-'+key).setOrigin(0).setDisplaySize(CS.WORLD_W,CS.WORLD_H).setDepth(2);
    const soft = document.createElement('canvas');
    soft.width=CS.VIEW_W/4; soft.height=CS.VIEW_H/4;
    scene.soft=soft.getContext('2d');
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

  function light(s,dt) {
    const ctx=s.octx, c=s.lightCtx, cam=s.camera, p=s.player;
    const W=CS.VIEW_W, H=CS.VIEW_H;
    s.night += (Number(CS.Settings.timeOfDay==='night')-s.night)*(1-Math.exp(-4*dt));
    const n=s.night;
    s.sun.setAlpha(1-.94*n);
    const sx=Math.round(cam.scrollX), sy=Math.round(cam.scrollY);
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,W,H);
    c.setTransform(.5,0,0,.5,-sx*.5,-sy*.5);
    c.globalCompositeOperation='copy';
    c.fillStyle='rgba(4,19,42,'+(.29+n*(.42+.25*CS.Settings.darkness))+')';
    c.fillRect(sx,sy,W,H);
    c.globalCompositeOperation='destination-out';
    // Feather the periphery independently from hard wall occlusion.
    function sight(a,strength) {
      c.save();
      s.polygonPath(c,a.vis.polygon,a.x,a.y); c.clip();
      glow(c,a.x,a.y,a.vis.nearRadius*1.65,'0,0,0',strength*.85);
      c.translate(a.x,a.y); c.rotate(a.angle);
      const r=a.vis.coneRange;
      c.scale(1,.88-.36*n);
      glow(c,r*.27,0,r*.84,'0,0,0',strength);
      c.restore();
    }
    for (const a of [p,...s.bots]) {
      if (a.alive && a.sprite.visible) glow(c,a.x,a.y,44,'0,0,0',.66*n);
    }
    p.vis=s.vis;
    sight(p,.94-.38*n);
    for(const a of s.bots) if(a.vis && a.alive) sight(a,.68-.31*n);
    if(s.flashPoly) {
      c.save(); s.polygonPath(c,s.flashPoly,p.x,p.y); c.clip();
      glow(c,p.x,p.y,s.muzzleIllumR,'0,0,0',s.muzzleIllum/s.muzzleIllumMax); c.restore();
    }
    if(n>.01) for(const l of s.lamps) {
      if(l.x<sx-l.r||l.x>sx+W+l.r||l.y<sy-l.r||l.y>sy+H+l.r) continue;
      c.save(); s.polygonPath(c,l.poly,l.x,l.y); c.clip();
      glow(c,l.x,l.y,l.r,'0,0,0',.69*n);
      c.globalCompositeOperation='source-over';
      glow(c,l.x,l.y,l.r*.87,l.cold?'101,203,245':'255,158,50',.42*n);
      c.restore();
    }
    c.globalCompositeOperation='source-over';
    // Smooth projected edges at quarter resolution. Entity occlusion stays exact.
    const soft=s.soft;
    soft.globalCompositeOperation='copy';
    soft.filter='blur(3px)';
    soft.drawImage(s.lightCanvas,0,0,W/4,H/4);
    ctx.drawImage(soft.canvas,0,0,W,H);
    ctx.setTransform(1,0,0,1,-sx,-sy);
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    if(n>.01) for(const l of s.lamps) {
      glow(ctx,l.x,l.y,45,l.cold?'110,196,255':'255,143,42',.65*n);
      ctx.fillStyle='rgba(255,252,208,'+n+')';ctx.fillRect(l.x-9,l.y-5,18,4);
    }
    // Drifting marine haze and a warm shaft of sunlight
    glow(ctx,sx+215+Math.sin(s.elapsed*.13)*92,sy+55,850,'255,200,120',.16*(1-n));
    glow(ctx,sx+950+Math.sin(s.elapsed*.16)*260,sy+730,620,'132,189,219',.075);
    // Broken glints along the quay edge.
    if (s.mapId === 'quay') {
      const margin = 76*s.mapMult;
      for (let i=0;i<230;i++) {
        const y=(i*191)%CS.WORLD_H;
        const x=(i%2 ? CS.WORLD_W-margin : 0)+(i*41)%margin;
        ctx.fillStyle='rgba(142,213,225,'+(.1+.09*Math.sin(i+s.elapsed*2.5))+')';
        ctx.fillRect(x+4*Math.sin(s.elapsed+i),y,11+i%19,1.5);
      }
    }
    ctx.restore();
  }

  // Stable samples from the same distribution used to generate bullet endpoints.
  let seed=961;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const samples=Array.from({length:180},()=>[CS.scatter(random), CS.scatter(random)]);
  function aim(s) {
    const ctx=s.octx, p=s.player, w=CS.Weapons[p.weaponSlot];
    ctx.save();
    if(s.targeting) {
      const t=s.getGrenadeTarget();
      glow(ctx,t.x,t.y,95,'255,134,24',.84);
    } else if(w.melee) {
      ctx.translate(p.x,p.y); ctx.rotate(p.angle);
      glow(ctx,30,0,29,'255,225,154',.7);
    } else {
      const a=s.getAimPoint(), muzzle=s.muzzlePoint(p,w);
      const ca=Math.cos(a.baseAngle), sn=Math.sin(a.baseAngle);
      const blocked=CS.segmentBlocked(muzzle.x,muzzle.y,a.tx,a.ty);
      const hot=s.hitmarkerT>0;
      const color=hot?'255,82,62':p.reloading?'189,198,202':blocked?'255,168,52':'91,255,220';
      ctx.translate(a.tx,a.ty);ctx.rotate(a.baseAngle);
      const size=Math.max(1,1.1/CS.Input.pxPerUnit);
      const x=a.dispA,y=a.dispP;
      ctx.save();
      ctx.scale(x,y);
      glow(ctx,0,0,1.35,'8,24,30',.65);
      glow(ctx,0,0,1,color,.65);
      ctx.restore();
      ctx.fillStyle='rgba('+color+',.63)';
      for(const [u,v] of samples) ctx.fillRect(u*x-size*.5,v*y-size*.5,size,size);
      ctx.fillStyle=hot?'#fff4df':'#f3fffe';
      ctx.fillRect(-size,-size,2*size,2*size);
      if(blocked) {
        ctx.rotate(-a.baseAngle);
        const hit=CS.rayWall(muzzle.x,muzzle.y,Math.atan2(a.ty-muzzle.y,a.tx-muzzle.x),a.aimDist+w.muzzle);
        glow(ctx,hit.x-a.tx,hit.y-a.ty,16,'255,126,24',.92);
      }
    }
    ctx.restore();
  }
  return {build,light,aim};
})();
