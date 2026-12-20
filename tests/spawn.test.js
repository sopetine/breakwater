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
