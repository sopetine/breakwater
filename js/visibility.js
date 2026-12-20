/* Breakwater // Visibility — raycast visibility polygon (Byron Knoll-style)
   Smooth forward range falloff with a short peripheral field. */
window.CS = window.CS || {};

CS.Visibility = class {
  constructor() {
    this.coneRange = 1450;
    this.nearRadius = 355;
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

  compute(ox, oy, aimAngle, dead = false) {
    const front = dead ? 90 : this.coneRange;
    const back = dead ? 90 : this.nearRadius;
    const offset = (front - back) / 2;
    this.origin.x = ox; this.origin.y = oy;
    this.centerX = ox + Math.cos(aimAngle) * offset;
    this.centerY = oy + Math.sin(aimAngle) * offset;
    this.radius = (front + back) / 2;
    this.polygon = [];
    for (const a of this.rayAngles(ox, oy, this.rays, true, front)) {
      // Intersect this ray with the forward-offset circle, stopping at the first wall.
      const axial = offset * Math.cos(a - aimAngle);
      const reach = axial + Math.sqrt(axial * axial + front * back);
      const {x, y} = CS.rayWall(ox, oy, a, reach);
      this.polygon.push({x, y});
    }
    return this.polygon;
  }

  falloff(ctx) {
    const {x, y} = this.origin;
    // Moving the inner circle slightly forward keeps the front bright while
    // giving the longest transition to the area behind the player.
    const dx = this.centerX - x, dy = this.centerY - y;
    const rear = this.radius - Math.hypot(dx, dy);
    const inner = this.radius - rear * .65;
    const g = ctx.createRadialGradient(x + dx*1.18, y + dy*1.18, inner,
      this.centerX, this.centerY, this.radius);
    for (const [t,alpha] of [[0,1],[.15,.96],[.35,.72],[.55,.4],[.8,.10],[1,0]]) {
      g.addColorStop(t,'rgba(0,0,0,' + alpha + ')');
    }
    return g;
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
