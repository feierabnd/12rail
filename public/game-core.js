(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CityHeatCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TAU = Math.PI * 2;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(from, to, amount) {
    return from + (to - from) * amount;
  }

  function normalizeAngle(angle) {
    let result = angle % TAU;
    if (result > Math.PI) result -= TAU;
    if (result <= -Math.PI) result += TAU;
    return result;
  }

  function angleDifference(from, to) {
    return normalizeAngle(to - from);
  }

  function distance(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  function isOnRoad(x, y, roads) {
    const half = roads.width / 2;
    return roads.vertical.some((roadX) => Math.abs(x - roadX) <= half) ||
      roads.horizontal.some((roadY) => Math.abs(y - roadY) <= half);
  }

  function circleIntersectsRect(x, y, radius, rect) {
    const nearestX = clamp(x, rect.x, rect.x + rect.w);
    const nearestY = clamp(y, rect.y, rect.y + rect.h);
    return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
  }

  function resolveCircleRect(x, y, radius, rect) {
    const nearestX = clamp(x, rect.x, rect.x + rect.w);
    const nearestY = clamp(y, rect.y, rect.y + rect.h);
    let dx = x - nearestX;
    let dy = y - nearestY;
    let length = Math.hypot(dx, dy);
    if (length >= radius) return null;
    if (length === 0) {
      const left = Math.abs(x - rect.x);
      const right = Math.abs(rect.x + rect.w - x);
      const top = Math.abs(y - rect.y);
      const bottom = Math.abs(rect.y + rect.h - y);
      const smallest = Math.min(left, right, top, bottom);
      if (smallest === left) return { x: rect.x - radius, y, nx: -1, ny: 0 };
      if (smallest === right) return { x: rect.x + rect.w + radius, y, nx: 1, ny: 0 };
      if (smallest === top) return { x, y: rect.y - radius, nx: 0, ny: -1 };
      return { x, y: rect.y + rect.h + radius, nx: 0, ny: 1 };
    }
    return {
      x: nearestX + (dx / length) * radius,
      y: nearestY + (dy / length) * radius,
      nx: dx / length,
      ny: dy / length
    };
  }

  function resolveCirclePair(a, b, aShare = 0.5) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minimum = a.radius + b.radius;
    const squaredDistance = dx * dx + dy * dy;
    if (squaredDistance >= minimum * minimum) return null;
    const length = Math.sqrt(squaredDistance);
    const nx = length > 0 ? dx / length : 1;
    const ny = length > 0 ? dy / length : 0;
    const overlap = minimum - length;
    const share = clamp(aShare, 0, 1);
    const aMovement = overlap * share;
    const bMovement = overlap - aMovement;
    return {
      ax: a.x - nx * aMovement,
      ay: a.y - ny * aMovement,
      bx: b.x + nx * bMovement,
      by: b.y + ny * bMovement,
      nx,
      ny,
      overlap
    };
  }

  function shakeOffset(trauma, phase, maxOffset) {
    const strength = clamp(trauma, 0, 1) ** 2;
    return {
      x: Math.sin(phase * 91) * maxOffset * strength,
      y: Math.cos(phase * 73) * maxOffset * 0.6 * strength
    };
  }

  function createFeedback(options = {}) {
    const decay = typeof options.decay === 'number' && options.decay > 0 ? options.decay : 1.4;
    let trauma = 0;
    let stopDeadline = null;
    let slow = 0.05;
    let lastNow = null;
    return {
      get trauma() { return trauma; },
      get timeScale() { return stopDeadline === null ? 1 : slow; },
      addTrauma(amount) {
        trauma = clamp(trauma + Math.max(0, amount), 0, 1);
      },
      hitStop(duration, settings = {}) {
        if (!(duration > 0)) return;
        const factor = clamp(settings.slow == null ? 0.05 : settings.slow, 0, 1);
        const now = lastNow == null ? 0 : lastNow;
        if (stopDeadline === null) {
          slow = factor;
          stopDeadline = now + duration;
        } else {
          slow = Math.min(slow, factor);
          stopDeadline = Math.max(stopDeadline, now + duration);
        }
      },
      update(now) {
        if (lastNow === null) lastNow = now;
        const realDt = Math.max(0, now - lastNow);
        lastNow = now;
        if (trauma > 0) trauma = Math.max(0, trauma - decay * realDt);
        if (stopDeadline !== null && now >= stopDeadline) stopDeadline = null;
      },
      reset() {
        trauma = 0;
        stopDeadline = null;
        lastNow = null;
      }
    };
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(safe / 60);
    const remainder = safe % 60;
    return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function maxForwardSpeed(onRoad) {
    return onRoad ? 330 : 165;
  }

  function policeSpeedLimit(onRoad) {
    return maxForwardSpeed(onRoad) * 0.97;
  }

  function steppedPerson(person, controls, dt, speed = 112) {
    const horizontal = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
    const vertical = (controls.down ? 1 : 0) - (controls.up ? 1 : 0);
    const moving = horizontal !== 0 || vertical !== 0;
    if (!moving) {
      return { x: person.x, y: person.y, angle: person.angle, phase: person.phase, moving: false };
    }
    const length = Math.hypot(horizontal, vertical);
    const angle = Math.atan2(vertical, horizontal);
    return {
      x: person.x + (horizontal / length) * speed * dt,
      y: person.y + (vertical / length) * speed * dt,
      angle: normalizeAngle(angle),
      phase: person.phase + dt * 10,
      moving: true
    };
  }

  function vehicleExitPosition(vehicle, side = 1, offset = 30) {
    return {
      x: vehicle.x + Math.sin(vehicle.angle) * offset * side,
      y: vehicle.y - Math.cos(vehicle.angle) * offset * side
    };
  }

  function steppedCar(car, controls, dt, roads) {
    const throttle = (controls.up ? 1 : 0) - (controls.down ? 1 : 0);
    const steering = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
    const onRoad = isOnRoad(car.x, car.y, roads);
    const maxForward = maxForwardSpeed(onRoad);
    const maxReverse = -115;
    const acceleration = onRoad ? 250 : 145;
    const drag = controls.handbrake ? 5.5 : (onRoad ? 1.25 : 3.4);
    let speed = car.speed;
    if (throttle > 0) speed += acceleration * dt;
    else if (throttle < 0) speed -= acceleration * 0.8 * dt;
    else speed -= Math.sign(speed) * Math.min(Math.abs(speed), 72 * dt);
    speed -= speed * drag * dt;
    speed = clamp(speed, maxReverse, maxForward);
    if (Math.abs(speed) < 1.5 && throttle === 0) speed = 0;
    const steeringStrength = clamp(Math.abs(speed) / 75, 0, 1) * (controls.handbrake ? 2.5 : 1.85);
    const direction = speed >= 0 ? 1 : -1;
    const angle = car.angle + steering * steeringStrength * direction * dt;
    return {
      x: car.x + Math.cos(angle) * speed * dt,
      y: car.y + Math.sin(angle) * speed * dt,
      angle: normalizeAngle(angle),
      speed,
      onRoad
    };
  }

  return {
    TAU,
    clamp,
    lerp,
    normalizeAngle,
    angleDifference,
    distance,
    isOnRoad,
    circleIntersectsRect,
    resolveCircleRect,
    resolveCirclePair,
    formatTime,
    seededRandom,
    maxForwardSpeed,
    policeSpeedLimit,
    steppedCar,
    steppedPerson,
    vehicleExitPosition,
    shakeOffset,
    createFeedback
  };
});
