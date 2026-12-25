const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../public/game-core.js');

const roads = { vertical: [100, 500], horizontal: [200, 600], width: 100 };

test('normalizeAngle keeps angles in the readable range', () => {
  assert.equal(core.normalizeAngle(Math.PI * 3), Math.PI);
  assert.equal(core.normalizeAngle(-Math.PI * 3), Math.PI);
  assert.ok(Math.abs(core.normalizeAngle(Math.PI / 2) - Math.PI / 2) < 0.00001);
});

test('isOnRoad recognizes vertical, horizontal and off-road positions', () => {
  assert.equal(core.isOnRoad(100, 350, roads), true);
  assert.equal(core.isOnRoad(350, 200, roads), true);
  assert.equal(core.isOnRoad(350, 350, roads), false);
});

test('circleIntersectsRect detects a collision near a building edge', () => {
  const building = { x: 100, y: 100, w: 100, h: 100 };
  assert.equal(core.circleIntersectsRect(95, 150, 10, building), true);
  assert.equal(core.circleIntersectsRect(80, 150, 10, building), false);
});

test('resolveCircleRect pushes a car out of a building', () => {
  const building = { x: 100, y: 100, w: 100, h: 100 };
  const outside = core.resolveCircleRect(95, 150, 10, building);
  assert.equal(outside.x, 90);
  assert.equal(outside.y, 150);
  const inside = core.resolveCircleRect(110, 150, 10, building);
  assert.equal(inside.x, 90);
  assert.equal(inside.y, 150);
});

test('resolveCirclePair separates overlapping vehicles without moving distant pairs', () => {
  const car = { x: 100, y: 100, radius: 17 };
  const officer = { x: 125, y: 100, radius: 16 };
  const resolution = core.resolveCirclePair(car, officer, 0.25);
  assert.ok(resolution);
  assert.equal(resolution.nx, 1);
  assert.equal(resolution.ny, 0);
  assert.equal(resolution.overlap, 8);
  assert.equal(resolution.ax, 98);
  assert.equal(resolution.bx, 131);
  assert.equal(core.distance(resolution.ax, resolution.ay, resolution.bx, resolution.by), 33);
  assert.equal(core.resolveCirclePair(car, { x: 200, y: 100, radius: 16 }), null);
});

test('resolveCirclePair handles exactly overlapping vehicles deterministically', () => {
  const first = { x: 50, y: 60, radius: 10 };
  const second = { x: 50, y: 60, radius: 10 };
  const resolution = core.resolveCirclePair(first, second);
  assert.equal(resolution.nx, 1);
  assert.equal(resolution.ny, 0);
  assert.equal(resolution.ax, 40);
  assert.equal(resolution.bx, 60);
});

test('steppedCar accelerates and steers in the expected direction', () => {
  const car = { x: 100, y: 350, angle: 0, speed: 0 };
  const accelerated = core.steppedCar(car, { up: true, right: true }, 0.1, roads);
  assert.ok(accelerated.speed > 0);
  assert.ok(accelerated.angle > 0);
  assert.ok(accelerated.x > car.x);
  const left = core.steppedCar({ ...car, speed: 100 }, { left: true }, 0.1, roads);
  assert.ok(left.angle < 0);
});

test('off-road driving limits speed and handbrake slows the car', () => {
  const car = { x: 350, y: 350, angle: 0, speed: 300 };
  const offRoad = core.steppedCar(car, {}, 0.1, roads);
  assert.equal(offRoad.onRoad, false);
  assert.ok(offRoad.speed <= 165);
  const normal = core.steppedCar({ ...car, x: 100 }, {}, 0.1, roads);
  const braking = core.steppedCar({ ...car, x: 100 }, { handbrake: true }, 0.1, roads);
  assert.ok(braking.speed < normal.speed);
});

test('police top speed stays three percent below the player limit', () => {
  for (const onRoad of [true, false]) {
    const playerLimit = core.maxForwardSpeed(onRoad);
    const policeLimit = core.policeSpeedLimit(onRoad);
    assert.ok(policeLimit < playerLimit);
    assert.ok(Math.abs(policeLimit - playerLimit * 0.97) < 0.00001);
  }
});

test('formatTime clamps negative values and pads seconds', () => {
  assert.equal(core.formatTime(90), '01:30');
  assert.equal(core.formatTime(9.2), '00:10');
  assert.equal(core.formatTime(-4), '00:00');
});

test('seededRandom is deterministic', () => {
  const first = core.seededRandom(1997);
  const second = core.seededRandom(1997);
  assert.deepEqual([first(), first(), first()], [second(), second(), second()]);
});
