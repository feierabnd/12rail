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

  function distanceToSegmentSquared(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return (px - ax) ** 2 + (py - ay) ** 2;
    const amount = clamp(((px - ax) * dx + (py - ay) * dy) / lengthSquared, 0, 1);
    const x = ax + amount * dx;
    const y = ay + amount * dy;
    return (px - x) ** 2 + (py - y) ** 2;
  }

  function isOnRoad(x, y, roads) {
    if (roads.segments) {
      return roads.segments.some((road) => {
        const half = (road.width || roads.width || 30) / 2;
        if (road.bbox && (x < road.bbox[0] - half || x > road.bbox[2] + half || y < road.bbox[1] - half || y > road.bbox[3] + half)) return false;
        const points = road.points;
        for (let index = 0; index < points.length - 1; index += 1) {
          const start = points[index];
          const end = points[index + 1];
          if (distanceToSegmentSquared(x, y, start[0], start[1], end[0], end[1]) <= half * half) return true;
        }
        return false;
      });
    }
    const half = roads.width / 2;
    return roads.vertical.some((roadX) => Math.abs(x - roadX) <= half) ||
      roads.horizontal.some((roadY) => Math.abs(y - roadY) <= half);
  }

  function measureRoad(points) {
    const cumulative = [0];
    let length = 0;
    for (let index = 0; index < points.length - 1; index += 1) {
      length += distance(points[index][0], points[index][1], points[index + 1][0], points[index + 1][1]);
      cumulative.push(length);
    }
    return { cumulative, length };
  }

  function pointAlongRoad(road, offset) {
    const points = road.points;
    const metrics = road.cumulative ? road : measureRoad(points);
    if (metrics.length === 0) return { x: points[0][0], y: points[0][1], angle: 0, segmentIndex: 0 };
    const safeOffset = clamp(offset, 0, metrics.length);
    let low = 0;
    let high = metrics.cumulative.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (metrics.cumulative[middle] <= safeOffset) low = middle;
      else high = middle - 1;
    }
    const segmentIndex = Math.min(low, points.length - 2);
    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    const segmentLength = metrics.cumulative[segmentIndex + 1] - metrics.cumulative[segmentIndex];
    const amount = segmentLength > 0 ? (safeOffset - metrics.cumulative[segmentIndex]) / segmentLength : 0;
    return {
      x: lerp(start[0], end[0], amount),
      y: lerp(start[1], end[1], amount),
      angle: Math.atan2(end[1] - start[1], end[0] - start[0]),
      segmentIndex
    };
  }

  function advanceRoadOffset(road, offset, direction, amount) {
    let nextOffset = offset + direction * amount;
    let nextDirection = direction;
    if (nextOffset > road.length) {
      nextOffset = road.length * 2 - nextOffset;
      nextDirection *= -1;
    } else if (nextOffset < 0) {
      nextOffset = -nextOffset;
      nextDirection *= -1;
    }
    return { offset: clamp(nextOffset, 0, road.length), direction: nextDirection };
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
    distanceToSegmentSquared,
    isOnRoad,
    measureRoad,
    pointAlongRoad,
    advanceRoadOffset,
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
