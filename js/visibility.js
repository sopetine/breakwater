/* Breakwater // Visibility — raycast visibility polygon (Byron Knoll-style)
   Smooth forward range falloff with a short peripheral field. */
window.CS = window.CS || {};

CS.Visibility = class {
  constructor() {
    this.coneHalf = 1.0;
    this.coneRange = 900;
    this.nearRadius = 125;
    this.rays = 240;
    this.polygon = [];         // [{x,y}] around full circle, angular order
    this.origin = { x: 0, y: 0 };
  }

  rayAngles(ox, oy, rays, corners = true, range = Infinity) {
    const TAU = Math.PI * 2;
    const angles = [];
    for (let i = 0; i < rays; i++) angles.push(i / rays * TAU);
    const epsilon = 0.0002;
    // Uniform rays alone round off wall corners and fill shadows with light.
    if (corners) for (const w of CS.Walls) {
      const xs = [w.x, w.x + w.w], ys = [w.y, w.y + w.h];
      for (const x of xs) for (const y of ys) {
        if (x === ox && y === oy) continue;
        const dx = x - ox, dy = y - oy;
        if (dx * dx + dy * dy > (range + 64) * (range + 64)) continue;
        const base = (Math.atan2(dy, dx) + TAU) % TAU;
        angles.push((base - epsilon + TAU) % TAU, base, (base + epsilon) % TAU);
      }
    }
    angles.sort((a, b) => a - b);
    return angles;
  }

  compute(ox, oy, aimAngle, dead = false, time = 0) {
    this.origin.x = ox; this.origin.y = oy;
    this.polygon = this.computePoints(ox, oy, aimAngle, dead, time);
    return this.polygon;
  }

  computePoints(ox, oy, aimAngle, dead = false, time = 0, rays = this.rays, corners = true) {
    const pts = [];
    const near = dead ? 90 : this.nearRadius;
    const range = dead ? 90 : this.coneRange;
    const half = dead ? Math.PI : this.coneHalf;
    for (const a of this.rayAngles(ox, oy, rays, corners, range)) {
      let maxDist;
      if (dead) {
        maxDist = near;
      } else {
        const rel = Math.abs(CS.angleDiff(a, aimAngle));
        // Rounded shoulders meet a short rear field. Walls always cut the rays first.
        const t = Math.min(1, Math.max(0, (rel - half * .66) / (half * .68)));
        const peripheral = near * (.86 + .14 * Math.cos(rel));
        const front = range * (.84 + .16 * Math.cos(rel));
        maxDist = front + (peripheral - front) * t * t * (3 - 2 * t);
      }
      const hit = CS.rayWall(ox, oy, a, maxDist);
      if (hit.dist < 4) { hit.x = ox + Math.cos(a) * 4; hit.y = oy + Math.sin(a) * 4; }
      pts.push({ x: hit.x, y: hit.y });
    }
    return pts;
  }

  /* full-circle raycast polygon: line-of-sight in all directions (muzzle flash) */
  computeCircle(ox, oy, range, rays = 140, corners = true) {
    const pts = [];
    for (const a of this.rayAngles(ox, oy, rays, corners, range)) {
      const hit = CS.rayWall(ox, oy, a, range);
      if (hit.dist < 4) { hit.x = ox + Math.cos(a) * 4; hit.y = oy + Math.sin(a) * 4; }
      pts.push({ x: hit.x, y: hit.y });
    }
    return pts;
  }

  containsIn(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  contains(x, y) {
    return this.containsIn(this.polygon, x, y);
  }
};
