const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const core = require('../public/game-core.js');
const map = require('../public/nordhausen-map.js');
const gameSource = fs.readFileSync(`${__dirname}/../public/game.js`, 'utf8');

const roads = { width: 30 * map.zoom, segments: map.roads };

function assertPointInWorld(point) {
  assert.equal(point.length, 2);
  assert.ok(Number.isFinite(point[0]) && Number.isFinite(point[1]));
  assert.ok(point[0] >= 0 && point[0] <= map.width);
  assert.ok(point[1] >= 0 && point[1] <= map.height);
}

test('Nordhausen map includes real places and OpenStreetMap attribution', () => {
  assert.equal(map.name, 'Nordhausen');
  assert.equal(map.center.lat, 51.5051574);
  assert.equal(map.center.lon, 10.7925317);
  assert.equal(map.attribution, '© OpenStreetMap contributors');
  assert.equal(map.license, 'ODbL 1.0');
  assert.equal(map.copyrightUrl, 'https://www.openstreetmap.org/copyright');
  assert.equal(map.places.bahnhof.name, 'Bahnhof Nordhausen');
  assert.equal(map.places.theater.name, 'Theater Nordhausen');
  assert.equal(map.places.klinikum.name, 'Südharz Klinikum');
  assert.ok(map.roads.some((road) => road.name === 'Bahnhofstraße'));
  assert.ok(map.roads.some((road) => road.name === 'Förstemannstraße'));
});

test('projected roads have valid geometries, widths and bounds', () => {
  assert.ok(map.roads.length > 500);
  map.roads.forEach((road) => {
    assert.ok(road.points.length >= 2);
    assert.ok(road.width > 0);
    assert.ok(road.length > 0);
    assert.equal(road.bbox.length, 4);
    road.points.forEach(assertPointInWorld);
    assert.equal(core.isOnRoad(road.points[0][0], road.points[0][1], { width: 30, segments: [road] }), true);
  });
});

test('map zoom gives every road room for the existing car dimensions', () => {
  assert.equal(map.zoom, 2);
  assert.equal(map.width, 4800);
  assert.equal(map.height, 3600);
  const narrowestRoad = Math.min(...map.roads.map((road) => road.width));
  assert.ok(narrowestRoad >= 52, `Narrowest road: ${narrowestRoad}`);
});

test('road surfaces cover building overlaps and have collision priority', () => {
  const layerStart = gameSource.indexOf('  function buildCityLayer() {');
  const layerEnd = gameSource.indexOf('  function paintGround', layerStart);
  const layer = gameSource.slice(layerStart, layerEnd);
  assert.ok(layer.indexOf('city.buildings.forEach') < layer.indexOf('drawRoads(layer)'));
  const collisionStart = gameSource.indexOf('  function resolveBuildingCollisions(vehicle) {');
  const collisionEnd = gameSource.indexOf('  function updateCar', collisionStart);
  const collision = gameSource.slice(collisionStart, collisionEnd);
  assert.ok(collision.includes('core.isOnRoad(vehicle.x, vehicle.y, ROADS) ? [] : nearbyBuildings'));
  const minimapStart = gameSource.indexOf('  function buildMinimapLayer() {');
  const minimapEnd = gameSource.indexOf('  function drawMinimap()', minimapStart);
  const minimap = gameSource.slice(minimapStart, minimapEnd);
  assert.ok(minimap.indexOf('city.buildings.forEach') < minimap.indexOf('ROADS.segments.forEach'));
});

test('building and park polygons stay inside the playable world', () => {
  assert.ok(map.buildings.length > 1000);
  for (const feature of [...map.buildings, ...map.parks, ...map.water]) {
    assert.ok(feature.points.length >= 3);
    assert.ok(feature.w > 0 && feature.h > 0);
    feature.points.forEach(assertPointInWorld);
    assert.ok(feature.x >= 0 && feature.y >= 0);
    assert.ok(feature.x + feature.w <= map.width);
    assert.ok(feature.y + feature.h <= map.height);
  }
});

test('spawn and every mission access point are on a real road', () => {
  assert.equal(core.isOnRoad(map.spawn.x, map.spawn.y, roads), true);
  assert.ok(Number.isFinite(map.spawn.angle));
  for (const key of ['bahnhof', 'theater', 'klinikum', 'hochschule', 'ifa', 'rathaus']) {
    const place = map.places[key];
    assert.equal(core.isOnRoad(place.x, place.y, roads), true, key);
    assert.ok(place.accessDistance <= 88 * map.zoom, `${key} access distance ${place.accessDistance}`);
    assert.ok(place.x >= 0 && place.x <= map.width);
    assert.ok(place.y >= 0 && place.y <= map.height);
  }
});

test('railways, waterways, trees and districts are available to the renderer', () => {
  assert.ok(map.railways.length > 50);
  assert.ok(map.waterways.length > 0);
  assert.ok(map.trees.length > 500);
  assert.equal(map.districts.length, 6);
  map.districts.forEach((district) => {
    assert.ok(district.name.length > 0);
    assertPointInWorld([district.x, district.y]);
  });
});
