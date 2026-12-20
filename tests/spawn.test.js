const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
global.window = global;
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/world.js'), 'utf8'));

test('quay player spawn has clearance in every movement direction', () => {
  CS.setMap('quay', 1);
  const { x, y } = CS.PLAYER_SPAWN;
  const radius = 13;

  assert.equal(CS.collidesWall(x, y, radius), false, 'player spawn overlaps a wall');
  for (const [dx, dy, direction] of [[0, -24, 'up'], [0, 24, 'down'], [-24, 0, 'left'], [24, 0, 'right']]) {
    assert.equal(
      CS.collidesWall(x + dx, y + dy, radius),
      false,
      `player cannot move ${direction} from the spawn`,
    );
  }
});

test('deployment anchors produce open, separated diagonal points', () => {
  CS.setMap('quay', 1);
  const used = [];
  for (const [nx, ny] of CS.DEPLOYMENT_ANCHORS) {
    const point = CS.openPointNear(nx * CS.WORLD_W, ny * CS.WORLD_H, 16, used);
    assert.ok(point, 'deployment anchor should have a nearby open point');
    assert.equal(CS.collidesWall(point[0], point[1], 16), false);
    for (const other of used) {
      assert.ok(Math.hypot(point[0] - other[0], point[1] - other[1]) >= 120);
    }
    used.push(point);
  }
});

test('Dust2 2x2 connects both deployments and patrol routes to A at every size', () => {
  for (const scale of Object.values(CS.MAP_SCALES)) {
    CS.setMap('dust', scale);
    assert.deepEqual(CS.Sites.map(site => site.label), ['A']);
    const {x,y} = CS.Sites[0];
    const flow = new CS.FlowField(32);
    flow.compute(x,y);
    assert.ok(!CS.collidesWall(x,y,16));
    assert.equal(flow.dist.filter(d => d>=0).length,flow.blocked.filter(w => !w).length);
    assert.ok(CS.BlueSpawns.some(([u,v]) => u===CS.PLAYER_SPAWN.x && v===CS.PLAYER_SPAWN.y));
    assert.ok(CS.BlueSpawns.length >= 7 && CS.RedSpawns.length >= 7);
    for (const [px,py] of [...CS.BlueSpawns,...CS.RedSpawns,...CS.Spawns]) {
      assert.ok(!CS.collidesWall(px,py,13), 'blocked spawn '+[px,py]);
      const gx = Math.floor(px/32), gy = Math.floor(py/32);
      const connected = [-1,0,1].some(dx => [-1,0,1].some(dy => flow.dist[flow.idx(gx+dx,gy+dy)] >= 0));
      assert.ok(connected,'no route from '+[px,py,scale]);
    }
  }
});
