/* Breakwater // World — map data, collision, raycasting, flow-field navigation */
window.CS = window.CS || {};

CS.VIEW_W = 1600;
CS.VIEW_H = 1000;

/* Match settings (start screen) + bot difficulty presets */
CS.Settings = { blueBots: 3, redBots: 4, difficulty: 'normal', mode: 'single', map: 'dust', mapSize: 'large', darkness: 1, timeOfDay: 'day' };
CS.DIFFICULTY = {
  easy:   { aim: 0.45, reaction: 1.8, dmg: 0.7, speed: 0.85, burst: 1.35, detect: 0.8 },
  normal: { aim: 1, reaction: 1, dmg: 1, speed: 1, burst: 1, detect: 1 },
  hard:   { aim: 1.5, reaction: 0.55, dmg: 1.25, speed: 1.15, burst: 0.8, detect: 1.2 },
};
CS.BOT_PROFILES = [
  { name: 'rusher', speed: 1.25, accuracy: 0.85, scan: 0, patrol: 2 },
  { name: 'careful', speed: 0.72, accuracy: 1.15, scan: 2, patrol: 8 },
  { name: 'flanker', speed: 1, accuracy: 1, scan: 0.5, patrol: 4 },
];
CS.DEPLOYMENT_ANCHORS = [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];

CS.MAP_SCALES = { small: 1, medium: 1.5, large: 2 };
CS.MAPS = {
  // Top-down projection of the supplied de_dust2_2x2 BSP. Large uses
  // the source scale, with the upper walkway and lower road joined in 2D.
  dust: {
    width: 1600, height: 2336,
    walls: [
      [0,0,1600,160], [0,2208,1600,128], [0,160,64,2048], [1408,160,192,2048],
      [64,160,960,152], [1312,160,96,384], [64,312,576,120], [64,432,320,240],
      [776,488,376,56], [64,672,576,224], [768,664,384,328],
      [1312,800,96,384], [64,896,192,544], [384,896,8,416], [448,992,704,96],
      [448,1088,320,224], [1312,1184,8,32], [1312,1280,8,256], [448,1312,336,128],
      [896,1312,96,256], [1136,1312,16,256], [64,1440,64,128], [704,1440,80,128],
      [512,1536,32,32], [1312,1536,96,160], [64,1568,192,432], [328,1568,184,80],
      [896,1568,256,128], [328,1648,248,240], [896,1696,512,192], [328,1888,1080,32],
      [704,1920,704,224], [64,2000,448,16], [256,2144,1152,64],
      [496,512,64,64,'box'], [1024,160,36,36,'box'], [1120,416,32,32,'box'],
      [1024,456,32,32,'box'], [1152,488,32,32,'box'], [1360,752,48,48,'box'],
      [736,680,32,32,'box'], [704,800,10,68,'wall'], [512,896,32,32,'box'],
      [720,944,48,48,'box'], [336,960,48,48,'box'], [896,1088,64,64,'box'],
      [960,1088,32,32,'box'], [1376,1184,32,32,'box'], [848,1344,48,48,'box'],
      [992,1508,48,48,'box'], [1280,1592,32,64,'box'], [1152,1632,32,64,'box'],
      [344,1536,32,32,'box'], [256,1728,32,64,'box'], [672,1856,48,48,'box'],
      [784,1544,32,12,'door'], [864,1520,32,12,'door'], [784,1856,32,12,'door'],
      [864,1872,32,12,'door']
    ].map(([x,y,w,h,kind]) => ({x,y,w,h,kind})),
    sites: [{x:1088,y:464,label:'A'}],
    lamps: [[578,436],[1060,316],[1166,524],[1306,365],[1130,548],[764,730],
      [303,900],[1156,1040],[770,1440],[1156,1624],[789,1686],[593,2012],[170,2020]],
    spawns: [
      [688,480], [460,620], [944,398], [1076,420], [1228,282], [1238,592],
      [976,610], [698,920], [468,944], [1220,980], [832,1240], [1094,1234],
      [342,1194], [674,1708], [826,1722], [474,1496], [612,2060], [1202,1464],
      [1368,1300], [980,1164]
    ],
    blueSpawns: [
      [736,464], [688,464], [640,464], [736,640], [592,464], [688,640],
      [640,640], [592,640], [544,640], [464,576], [736,576], [688,576],
      [640,576], [592,576], [784,576], [784,632], [592,512], [640,512],
      [688,512], [736,512]
    ],
    redSpawns: [
      [96,2048], [96,2096], [96,2144], [144,2144], [144,2096], [144,2048],
      [192,2144], [192,2096], [192,2048], [240,2096], [240,2048], [288,2096],
      [288,2048], [364,2076], [364,2124], [328,2100], [328,2052]
    ],
    playerSpawn: {x:688,y:576},
  },
  quay: {
    width: 2240, height: 1520,
    walls: [
      [0,0,2240,90], [0,1430,2240,90], [0,90,90,1340], [2150,90,90,1340],
      [230,210,258,88], [230,308,258,88], [584,155,88,262], [768,265,210,78],
      [1070,90,76,213], [1290,180,286,92], [1480,286,96,205], [1710,215,74,74],
      [1840,335,198,78], [1950,425,88,202], [1210,390,130,130],
      [90,575,232,80], [450,500,84,215], [608,580,60,60], [780,470,95,280],
      [890,470,156,76], [1000,699,238,102], [1260,670,76,76], [1390,600,218,84],
      [1710,532,78,265], [1880,778,270,80], [162,795,92,235], [270,798,208,78],
      [585,805,74,220], [737,900,218,90], [967,914,76,76], [1160,916,78,228],
      [1375,844,210,86], [1513,945,72,170], [1700,1010,245,80], [1960,1010,70,70],
      [280,1100,82,80], [574,1160,260,88], [866,1214,86,216], [1050,1260,220,82],
      [1398,1220,225,82], [1790,1200,88,230], [1990,1200,78,78],
    ].map(([x,y,w,h]) => ({x,y,w,h})),
    sites: [{x: 1680,y: 896,label:'A'}, {x: 435,y: 1000,label:'B'}],
    spawns: [[155,190],[540,450],[1020,370],[1620,166],[2040,180],[1920,690],
      [2050,1330],[1660,1350],[1330,1080],[944,1100],[500,1325],[170,1210],
      [360,710],[710,762],[1160,600],[1650,480]],
    playerSpawn: {x:448,y:1216},
  },
};
CS.buildWallGrid = function () {
  const cell = 64;
  const cols = Math.max(1, Math.ceil(CS.WORLD_W / cell));
  const rows = Math.max(1, Math.ceil(CS.WORLD_H / cell));
  const cells = new Array(cols * rows);
  for (let i = 0; i < CS.Walls.length; i++) {
    const w = CS.Walls[i];
    const x0 = Math.max(0, Math.floor(w.x / cell));
    const y0 = Math.max(0, Math.floor(w.y / cell));
    const x1 = Math.min(cols - 1, Math.floor((w.x + w.w) / cell));
    const y1 = Math.min(rows - 1, Math.floor((w.y + w.h) / cell));
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const index = gy * cols + gx;
      if (!cells[index]) cells[index] = [];
      cells[index].push(i);
    }
  }
  CS.WallGrid = { cell, cols, rows, cells };
};

CS.setMap = function (mapId, mult = 1) {
  const def = CS.MAPS[mapId] || CS.MAPS.quay;
  CS.WORLD_W = (def.width || 1600) * mult;
  CS.WORLD_H = (def.height || 1000) * mult;
  CS.Walls = def.walls.map(w => ({ ...w, x: w.x * mult, y: w.y * mult, w: w.w * mult, h: w.h * mult }));
  const scaleSpawns = list => list.map(s => [s[0] * mult, s[1] * mult]);
  CS.Spawns = scaleSpawns(def.spawns);
  CS.BlueSpawns = scaleSpawns(def.blueSpawns || def.spawns);
  CS.RedSpawns = scaleSpawns(def.redSpawns || def.spawns);
  CS.Sites = def.sites.map(s => ({ ...s, x: s.x * mult, y: s.y * mult }));
  CS.PLAYER_SPAWN = { x: def.playerSpawn.x * mult, y: def.playerSpawn.y * mult };
  CS.buildWallGrid();
};
CS.setMapScale = function (mult) { CS.setMap(CS.Settings.map || 'quay', mult); };
CS.setMap(CS.Settings.map, CS.MAP_SCALES[CS.Settings.mapSize]);

/* circle vs rect */
CS.circleRect = function (cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
};

CS.collidesWall = function (x, y, r) {
  const grid = CS.WallGrid;
  if (grid) {
    const x0 = Math.max(0, Math.floor((x - r) / grid.cell));
    const y0 = Math.max(0, Math.floor((y - r) / grid.cell));
    const x1 = Math.min(grid.cols - 1, Math.floor((x + r) / grid.cell));
    const y1 = Math.min(grid.rows - 1, Math.floor((y + r) / grid.cell));
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const list = grid.cells[gy * grid.cols + gx];
      if (list) for (const i of list) if (CS.circleRect(x, y, r, CS.Walls[i])) return true;
    }
    return false;
  }
  for (const w of CS.Walls) if (CS.circleRect(x, y, r, w)) return true;
  return false;
};

CS.openPointNear = function (x, y, radius = 13, used = []) {
  const clamp = (v, max) => Math.max(radius, Math.min(max - radius, v));
  for (let ring = 0; ring <= 12; ring++) {
    const distance = ring * 48;
    const steps = ring === 0 ? 1 : 16;
    for (let i = 0; i < steps; i++) {
      const angle = i / steps * Math.PI * 2;
      const px = clamp(x + Math.cos(angle) * distance, CS.WORLD_W);
      const py = clamp(y + Math.sin(angle) * distance, CS.WORLD_H);
      if (used.some(p => Math.hypot(p[0] - px, p[1] - py) < 120)) continue;
      if (!CS.collidesWall(px, py, radius)) return [px, py];
    }
  }
  return null;
};

/* segment vs rect (slab method) -> t in [0,1] or -1 */
CS.segRect = function (x1, y1, x2, y2, rect) {
  const dx = x2 - x1, dy = y2 - y1;
  let tmin = 0, tmax = 1;
  for (const [p, d, min, max] of [[x1, dx, rect.x, rect.x + rect.w], [y1, dy, rect.y, rect.y + rect.h]]) {
    if (Math.abs(d) < 1e-9) {
      if (p < min || p > max) return -1;
    } else {
      let t1 = (min - p) / d, t2 = (max - p) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
};

/* nearest wall hit distance along ray; maxDist cap. returns {dist, x, y, wall} */
CS.rayWall = function (ox, oy, angle, maxDist) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let best = maxDist, hit = null;
  const testWall = w => {
    // skip walls containing the ray origin (degenerate case)
    if (ox > w.x && ox < w.x + w.w && oy > w.y && oy < w.y + w.h) return;
    const t = CS.segRect(ox, oy, ox + dx * maxDist, oy + dy * maxDist, w);
    if (t >= 0) {
      const d = t * maxDist;
      if (d < best) { best = d; hit = w; }
    }
  };
  const grid = CS.WallGrid;
  if (!grid) {
    for (const w of CS.Walls) testWall(w);
    return { dist: best, x: ox + dx * best, y: oy + dy * best, wall: hit };
  }

  // DDA visits only grid cells crossed by the ray, not the whole map.
  const cell = grid.cell;
  let gx = Math.floor(ox / cell), gy = Math.floor(oy / cell);
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const nextX = stepX > 0 ? (gx + 1) * cell : gx * cell;
  const nextY = stepY > 0 ? (gy + 1) * cell : gy * cell;
  let tMaxX = stepX ? (nextX - ox) / dx : Infinity;
  let tMaxY = stepY ? (nextY - oy) / dy : Infinity;
  if (tMaxX < 0) tMaxX = 0;
  if (tMaxY < 0) tMaxY = 0;
  const tDeltaX = stepX ? Math.abs(cell / dx) : Infinity;
  const tDeltaY = stepY ? Math.abs(cell / dy) : Infinity;
  let t = 0;
  while (t <= maxDist) {
    if (gx >= 0 && gy >= 0 && gx < grid.cols && gy < grid.rows) {
      const list = grid.cells[gy * grid.cols + gx];
      if (list) for (const i of list) testWall(CS.Walls[i]);
    }
    if (tMaxX < tMaxY) {
      t = tMaxX; gx += stepX; tMaxX += tDeltaX;
    } else {
      t = tMaxY; gy += stepY; tMaxY += tDeltaY;
    }
    if (t > best) break;
  }
  return { dist: best, x: ox + dx * best, y: oy + dy * best, wall: hit };
};

/* exact segment-vs-walls test (line of sight) */
CS.segmentBlocked = function (x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1e-6) return false;
  const hit = CS.rayWall(x1, y1, Math.atan2(y2 - y1, x2 - x1), len);
  return !!hit.wall;
};

/* segment vs circle -> t of first hit or -1 */
CS.segCircle = function (x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = x1 + dx * t, py = y1 + dy * t;
  const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
  if (d2 > r * r) return -1;
  // approximate entry t by stepping back along the segment
  const back = Math.sqrt(Math.max(0, (r * r - d2) / len2));
  return Math.max(0, t - back);
};

/* angle difference normalized to [-PI, PI] */
CS.angleDiff = function (a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

CS.TURN_RATE = 16;
CS.turnActor = function (a, targetAngle, dt, rate = CS.TURN_RATE) {
  const maxDelta = rate * dt;
  a.angle += Math.max(-maxDelta, Math.min(maxDelta, CS.angleDiff(targetAngle, a.angle)));
  a.aimAngle = a.angle;
  if (a.sprite) a.sprite.setRotation(a.angle);
};

/* Flow field: BFS distance grid toward a target, for bot navigation */
CS.FlowField = class {
  constructor(cell = 32) {
    this.cell = cell;
    this.cols = Math.ceil(CS.WORLD_W / cell);
    this.rows = Math.ceil(CS.WORLD_H / cell);
    this.dist = new Int32Array(this.cols * this.rows);
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let gy = 0; gy < this.rows; gy++) {
      for (let gx = 0; gx < this.cols; gx++) {
        const x = gx * cell + cell / 2, y = gy * cell + cell / 2;
        this.blocked[gy * this.cols + gx] =
          (x < 0 || y < 0 || x > CS.WORLD_W || y > CS.WORLD_H || CS.collidesWall(x, y, 15)) ? 1 : 0;
      }
    }
    this.targetCell = -1;
  }
  idx(gx, gy) { return gy * this.cols + gx; }
  compute(tx, ty) {
    const gx = Math.max(0, Math.min(this.cols - 1, Math.floor(tx / this.cell)));
    const gy = Math.max(0, Math.min(this.rows - 1, Math.floor(ty / this.cell)));
    let start = this.idx(gx, gy);
    if (this.blocked[start]) {
      start = -1;
      // Actors can stand close to a wall; route to the nearest open cell.
      for (let radius = 1; radius <= 4 && start < 0; radius++) {
        for (let oy = -radius; oy <= radius && start < 0; oy++) {
          for (let ox = -radius; ox <= radius; ox++) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== radius) continue;
            const nx = gx + ox, ny = gy + oy;
            if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
            const ni = this.idx(nx, ny);
            if (!this.blocked[ni]) { start = ni; break; }
          }
        }
      }
    }
    if (start < 0) { this.targetCell = -1; this.dist.fill(-1); return; }
    if (start === this.targetCell) return;
    this.targetCell = start;
    this.dist.fill(-1);
    const queue = new Int32Array(this.cols * this.rows);
    let head = 0, tail = 0;
    this.dist[start] = 0; queue[tail++] = start;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % this.cols, cy = (cur / this.cols) | 0;
      const d = this.dist[cur] + 1;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ox, ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
        const ni = this.idx(nx, ny);
        if (this.blocked[ni] || this.dist[ni] !== -1) continue;
        this.dist[ni] = d;
        queue[tail++] = ni;
      }
    }
  }
  /* direction (unit vector) from world pos toward lowest-dist neighbor cell */
  direction(x, y) {
    const gx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cell)));
    const gy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cell)));
    const cur = this.idx(gx, gy);
    let best = this.dist[cur], bx = -1, by = -1;
    if (best < 0) best = Infinity;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = gx + ox, ny = gy + oy;
        if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
        if (ox && oy) { // no corner cutting
          if (this.blocked[this.idx(gx + ox, gy)] || this.blocked[this.idx(gx, gy + oy)]) continue;
        }
        const ni = this.idx(nx, ny);
        const d = this.dist[ni];
        if (d >= 0 && d < best) { best = d; bx = nx; by = ny; }
      }
    }
    if (bx < 0) return null;
    const tx = bx * this.cell + this.cell / 2, ty = by * this.cell + this.cell / 2;
    const dx = tx - x, dy = ty - y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }
};
