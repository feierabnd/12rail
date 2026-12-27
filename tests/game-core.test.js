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

test('isOnRoad supports projected OSM polylines and their individual widths', () => {
  const projected = {
    width: 30,
    segments: [{
      width: 20,
      points: [[0, 0], [100, 0], [100, 100]],
      bbox: [0, 0, 100, 100]
    }]
  };
  assert.equal(core.isOnRoad(50, 5, projected), true);
  assert.equal(core.isOnRoad(50, 11, projected), false);
  assert.equal(core.isOnRoad(105, 50, projected), true);
  assert.equal(core.isOnRoad(111, 50, projected), false);
});

test('road metrics locate points and reverse travel at polyline endpoints', () => {
  const road = { points: [[0, 0], [100, 0], [100, 100]], ...core.measureRoad([[0, 0], [100, 0], [100, 100]]) };
  assert.equal(road.length, 200);
  assert.deepEqual(road.cumulative, [0, 100, 200]);
  const middle = core.pointAlongRoad(road, 150);
  assert.equal(middle.x, 100);
  assert.equal(middle.y, 50);
  assert.equal(middle.angle, Math.PI / 2);
  assert.equal(middle.segmentIndex, 1);
  assert.deepEqual(core.advanceRoadOffset(road, 190, 1, 20), { offset: 190, direction: -1 });
  assert.deepEqual(core.advanceRoadOffset(road, 10, -1, 20), { offset: 10, direction: 1 });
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

test('steppedPerson normalizes diagonal movement and animates only while walking', () => {
  const person = { x: 50, y: 60, angle: 0, phase: 0 };
  const step = core.steppedPerson(person, { up: true, right: true }, 0.5, 100);
  assert.ok(Math.abs(core.distance(person.x, person.y, step.x, step.y) - 50) < 0.00001);
  assert.ok(Math.abs(step.angle + Math.PI / 4) < 0.00001);
  assert.equal(step.phase, 5);
  assert.equal(step.moving, true);
  const idle = core.steppedPerson(step, {}, 0.5, 100);
  assert.deepEqual(idle, { x: step.x, y: step.y, angle: step.angle, phase: step.phase, moving: false });
});

test('vehicleExitPosition places the player on either side relative to the car', () => {
  const car = { x: 100, y: 200, angle: 0 };
  assert.deepEqual(core.vehicleExitPosition(car, 1), { x: 100, y: 170 });
  assert.deepEqual(core.vehicleExitPosition(car, -1), { x: 100, y: 230 });
  const facingUp = core.vehicleExitPosition({ ...car, angle: -Math.PI / 2 }, 1);
  assert.ok(Math.abs(facingUp.x - 70) < 0.00001);
  assert.ok(Math.abs(facingUp.y - 200) < 0.00001);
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

test('createFeedback clamps trauma and returns it to zero within 1/decay real seconds', () => {
  const feedback = core.createFeedback({ decay: 1.4 });
  feedback.update(0);
  feedback.addTrauma(0.5);
  feedback.addTrauma(2);
  assert.equal(feedback.trauma, 1);
  feedback.update(0.5);
  assert.ok(feedback.trauma > 0);
  feedback.update(2);
  assert.equal(feedback.trauma, 0);
});

test('createFeedback keeps decaying trauma in real time while time scale is near zero', () => {
  const feedback = core.createFeedback({ decay: 1.4 });
  feedback.update(0);
  feedback.addTrauma(0.8);
  feedback.hitStop(10, { slow: 0 });
  assert.equal(feedback.timeScale, 0);
  const before = feedback.trauma;
  feedback.update(0.5);
  assert.ok(feedback.trauma < before);
  feedback.update(2);
  assert.equal(feedback.trauma, 0);
});

test('overlapping hit-stops share one deadline and restore time scale afterwards', () => {
  const feedback = core.createFeedback();
  feedback.update(0);
  feedback.hitStop(0.05);
  assert.equal(feedback.timeScale, 0.05);
  feedback.update(0.03);
  feedback.hitStop(0.08);
  assert.equal(feedback.timeScale, 0.05);
  feedback.update(0.06);
  assert.equal(feedback.timeScale, 0.05);
  feedback.update(0.12);
  assert.equal(feedback.timeScale, 1);
});

test('a hit during slow motion never speeds the game back up early', () => {
  const feedback = core.createFeedback();
  feedback.update(0);
  feedback.hitStop(0.2, { slow: 0.2 });
  assert.equal(feedback.timeScale, 0.2);
  feedback.update(0.05);
  feedback.hitStop(0.05, { slow: 0.05 });
  feedback.update(0.08);
  assert.equal(feedback.timeScale, 0.05);
  feedback.update(0.25);
  assert.equal(feedback.timeScale, 1);
});

test('shakeOffset scales with squared trauma and rests at zero', () => {
  const rest = core.shakeOffset(0, 1234, 22);
  assert.equal(rest.x, 0);
  assert.equal(rest.y, 0);
  const half = core.shakeOffset(0.5, 1234, 22);
  const full = core.shakeOffset(1, 1234, 22);
  assert.ok(Math.abs(half.x) < Math.abs(full.x) * 0.30);
  assert.ok(Math.abs(full.x) <= 22);
  assert.ok(Math.abs(full.y) <= 22 * 0.6);
});

test('createFeedback reset returns every channel to rest', () => {
  const feedback = core.createFeedback();
  feedback.update(0);
  feedback.addTrauma(0.5);
  feedback.hitStop(2);
  feedback.reset();
  assert.equal(feedback.trauma, 0);
  assert.equal(feedback.timeScale, 1);
});
