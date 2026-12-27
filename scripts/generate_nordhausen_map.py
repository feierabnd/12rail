#!/usr/bin/env python3

import argparse
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

SOUTH = 51.4916
WEST = 10.7637
NORTH = 51.5187
EAST = 10.8214
CENTER_LAT = 51.5051574
CENTER_LON = 10.7925317
MAP_ZOOM = 2.0
WORLD_WIDTH = round(2400 * MAP_ZOOM)
WORLD_HEIGHT = round(1800 * MAP_ZOOM)
METERS_PER_LAT = 110540
METERS_PER_LON = 111320 * math.cos(math.radians(CENTER_LAT))
SCALE = min(
    WORLD_WIDTH / ((EAST - WEST) * METERS_PER_LON),
    WORLD_HEIGHT / ((NORTH - SOUTH) * METERS_PER_LAT),
)
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / 'public' / 'nordhausen-map.js'
QUERY = f'''[out:json][timeout:90];
(
  way["highway"~"^(trunk|primary|secondary|tertiary|residential|unclassified|living_street)$"]({SOUTH},{WEST},{NORTH},{EAST});
  way["building"]({SOUTH},{WEST},{NORTH},{EAST});
  way["leisure"~"^(park|playground|pitch|garden)$"]({SOUTH},{WEST},{NORTH},{EAST});
  way["natural"="water"]({SOUTH},{WEST},{NORTH},{EAST});
  way["waterway"~"^(river|canal|stream)$"]({SOUTH},{WEST},{NORTH},{EAST});
  way["railway"~"^(rail|light_rail|tram)$"]({SOUTH},{WEST},{NORTH},{EAST});
  node["natural"="tree"]({SOUTH},{WEST},{NORTH},{EAST});
);
out geom;
'''
ROAD_WIDTHS = {
    'trunk': 46,
    'primary': 44,
    'secondary': 40,
    'tertiary': 36,
    'residential': 30,
    'unclassified': 32,
    'living_street': 26,
}
PLACE_DEFINITIONS = {
    'bahnhof': ('Bahnhof Nordhausen', 'BAHNHOF NORDHAUSEN', 51.493900, 10.789350),
    'theater': ('Theater Nordhausen', 'THEATER NORDHAUSEN', 51.503267, 10.797337),
    'klinikum': ('Südharz Klinikum', 'SÜDHARZ KLINIKUM', 51.515963, 10.795899),
    'hochschule': ('Hochschule Nordhausen', 'HOCHSCHULE NORDHAUSEN', 51.494182, 10.809587),
    'ifa': ('IFA-Museum Nordhausen', 'IFA-MUSEUM', 51.494868, 10.773294),
    'rathaus': ('Neues Rathaus / Kornmarkt', 'RATHAUS / KORNMARKT', 51.502000, 10.794700),
    'forstemannpark': ('Förstemannpark', 'FÖRSTEMANNPARK', 51.503232, 10.811241),
}
DISTRICT_DEFINITIONS = (
    ('KLINIKUM / NORD', 'klinikum'),
    ('BAHNHOFVIERTEL', 'bahnhof'),
    ('ALTSTADT', 'rathaus'),
    ('HOCHSCHULE / OST', 'hochschule'),
    ('FÖRSTEMANNPARK', 'forstemannpark'),
    ('IFA / WEST', 'ifa'),
)


def fetch_osm():
    request = Request(
        'https://overpass-api.de/api/interpreter',
        data=urlencode({'data': QUERY}).encode(),
        headers={'User-Agent': 'CityHeatMapGenerator/1.0 (local game development)'},
    )
    with urlopen(request, timeout=150) as response:
        return json.load(response)


def project(lon, lat):
    return (
        (lon - WEST) * METERS_PER_LON * SCALE,
        (NORTH - lat) * METERS_PER_LAT * SCALE,
    )


def clamp(value, minimum, maximum):
    return max(minimum, min(maximum, value))


def clean_points(points):
    cleaned = []
    for x, y in points:
        point = (
            round(clamp(x, 0, WORLD_WIDTH), 1),
            round(clamp(y, 0, WORLD_HEIGHT), 1),
        )
        if not cleaned or point != cleaned[-1]:
            cleaned.append(point)
    return cleaned


def point_segment_distance(point, start, end):
    px, py = point
    ax, ay = start
    bx, by = end
    dx = bx - ax
    dy = by - ay
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return (px - ax) ** 2 + (py - ay) ** 2, ax, ay, 0
    amount = clamp(((px - ax) * dx + (py - ay) * dy) / length_squared, 0, 1)
    x = ax + amount * dx
    y = ay + amount * dy
    return (px - x) ** 2 + (py - y) ** 2, x, y, amount


def simplify(points, tolerance):
    if len(points) <= 2:
        return points
    tolerance_squared = tolerance * tolerance
    kept = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        start_index, end_index = stack.pop()
        best_distance = tolerance_squared
        best_index = None
        for index in range(start_index + 1, end_index):
            distance, _, _, _ = point_segment_distance(points[index], points[start_index], points[end_index])
            if distance > best_distance:
                best_distance = distance
                best_index = index
        if best_index is not None:
            kept.add(best_index)
            stack.append((start_index, best_index))
            stack.append((best_index, end_index))
    return [point for index, point in enumerate(points) if index in kept]


def geometry_points(element):
    if element['type'] == 'node':
        return [(element['lon'], element['lat'])]
    return [
        (point['lon'], point['lat'])
        for point in element.get('geometry', [])
        if 'lon' in point and 'lat' in point
    ]


def projected_geometry(element, tolerance=0.7):
    geographic = geometry_points(element)
    if len(geographic) < 2:
        return []
    projected = [project(lon, lat) for lon, lat in geographic]
    return clean_points(simplify(projected, tolerance * MAP_ZOOM))


def bounds(points):
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def line_length(points):
    return sum(math.hypot(end[0] - start[0], end[1] - start[1]) for start, end in zip(points, points[1:]))


def line_record(element, points, width):
    tags = element.get('tags', {})
    return {
        'id': element['id'],
        'name': tags.get('name', ''),
        'highway': tags.get('highway', tags.get('railway', tags.get('waterway', ''))),
        'width': round(width * MAP_ZOOM, 1),
        'points': points,
        'bbox': bounds(points),
        'length': round(line_length(points), 1),
    }


def polygon_record(element, points):
    tags = element.get('tags', {})
    box = bounds(points)
    x = max(0, box[0])
    y = max(0, box[1])
    right = min(WORLD_WIDTH, box[2])
    bottom = min(WORLD_HEIGHT, box[3])
    return {
        'id': element['id'],
        'name': tags.get('name', ''),
        'kind': tags.get('building', tags.get('leisure', tags.get('natural', ''))),
        'x': round(x, 1),
        'y': round(y, 1),
        'w': round(max(0, right - x), 1),
        'h': round(max(0, bottom - y), 1),
        'points': points,
        'bbox': [round(x, 1), round(y, 1), round(right, 1), round(bottom, 1)],
    }


def nearest_access(lon, lat, roads):
    target = project(lon, lat)
    best = None
    for road in roads:
        points = road['points']
        for start, end in zip(points, points[1:]):
            distance_squared, x, y, _ = point_segment_distance(target, start, end)
            if best is None or distance_squared < best[0]:
                best = (distance_squared, x, y, math.atan2(end[1] - start[1], end[0] - start[0]), road['id'])
    if best is None:
        raise ValueError('No roads available for map access points')
    return {
        'x': round(best[1], 1),
        'y': round(best[2], 1),
        'angle': round(best[3], 5),
        'roadId': best[4],
        'distance': round(math.sqrt(best[0]), 1),
    }


def build_map(osm):
    elements = osm['elements']
    roads = []
    buildings = []
    parks = []
    water = []
    waterways = []
    railways = []
    trees = []
    for element in elements:
        tags = element.get('tags', {})
        if element['type'] == 'node' and tags.get('natural') == 'tree':
            x, y = project(element['lon'], element['lat'])
            trees.append({
                'id': element['id'],
                'x': round(clamp(x, 0, WORLD_WIDTH), 1),
                'y': round(clamp(y, 0, WORLD_HEIGHT), 1),
                'size': round((5 + element['id'] % 5) * MAP_ZOOM, 1),
            })
            continue
        if element['type'] != 'way':
            continue
        highway = tags.get('highway')
        if highway in ROAD_WIDTHS:
            points = projected_geometry(element, 0.65)
            if len(points) >= 2 and line_length(points) >= 8 * MAP_ZOOM:
                roads.append(line_record(element, points, ROAD_WIDTHS[highway]))
            continue
        if 'building' in tags and tags['building'] != 'no':
            points = projected_geometry(element, 0.45)
            if len(points) < 3:
                continue
            building = polygon_record(element, points)
            if building['w'] * building['h'] >= 12 * MAP_ZOOM ** 2 and building['w'] >= 2 * MAP_ZOOM and building['h'] >= 2 * MAP_ZOOM:
                buildings.append(building)
            continue
        if tags.get('leisure') in {'park', 'playground', 'pitch', 'garden'}:
            points = projected_geometry(element, 0.8)
            if len(points) >= 3:
                park = polygon_record(element, points)
                if park['w'] * park['h'] >= 30 * MAP_ZOOM ** 2:
                    parks.append(park)
            continue
        if tags.get('natural') == 'water':
            points = projected_geometry(element, 0.8)
            if len(points) >= 3:
                water.append(polygon_record(element, points))
            continue
        if tags.get('waterway') in {'river', 'canal', 'stream'}:
            points = projected_geometry(element, 0.65)
            if len(points) >= 2:
                width = {'river': 10, 'canal': 8, 'stream': 4}[tags['waterway']]
                waterways.append(line_record(element, points, width))
            continue
        if tags.get('railway') in {'rail', 'light_rail', 'tram'}:
            points = projected_geometry(element, 0.65)
            if len(points) >= 2:
                railways.append(line_record(element, points, 5))
    trees.sort(key=lambda tree: tree['id'])
    trees = trees[:2500]
    places = {}
    for key, (name, label, lat, lon) in PLACE_DEFINITIONS.items():
        access = nearest_access(lon, lat, roads)
        actual_x, actual_y = project(lon, lat)
        places[key] = {
            'name': name,
            'label': label,
            'x': access['x'],
            'y': access['y'],
            'actualX': round(actual_x, 1),
            'actualY': round(actual_y, 1),
            'roadId': access['roadId'],
            'accessDistance': access['distance'],
        }
    spawn_access = nearest_access(10.791168, 51.495698, roads)
    districts = []
    for name, place_key in DISTRICT_DEFINITIONS:
        place = places[place_key]
        districts.append({'name': name, 'x': place['actualX'], 'y': place['actualY']})
    return {
        'name': 'Nordhausen',
        'center': {'lat': CENTER_LAT, 'lon': CENTER_LON},
        'bbox': {'south': SOUTH, 'west': WEST, 'north': NORTH, 'east': EAST},
        'width': WORLD_WIDTH,
        'height': WORLD_HEIGHT,
        'scale': round(SCALE, 6),
        'zoom': MAP_ZOOM,
        'attribution': '© OpenStreetMap contributors',
        'license': 'ODbL 1.0',
        'copyrightUrl': 'https://www.openstreetmap.org/copyright',
        'spawn': {
            'x': spawn_access['x'],
            'y': spawn_access['y'],
            'angle': spawn_access['angle'],
            'roadId': spawn_access['roadId'],
        },
        'places': places,
        'districts': districts,
        'roads': roads,
        'buildings': buildings,
        'parks': parks,
        'water': water,
        'waterways': waterways,
        'railways': railways,
        'trees': trees,
    }


def write_map(data, output):
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    content = (
        '(function (root) {\n'
        "  'use strict';\n"
        f'  const data = {payload};\n'
        "  if (typeof module === 'object' && module.exports) module.exports = data;\n"
        '  if (root) root.NORDHAUSEN_MAP = data;\n'
        "})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(content, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', type=Path)
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    osm = json.loads(args.input.read_text(encoding='utf-8')) if args.input else fetch_osm()
    data = build_map(osm)
    write_map(data, args.output)
    print(
        f"Nordhausen: {len(data['roads'])} roads, {len(data['buildings'])} buildings, "
        f"{len(data['parks'])} parks, {len(data['railways'])} railways, {len(data['trees'])} trees"
    )
    print(f'Scale: {data["scale"]} game units per meter; zoom: {data["zoom"]}×; output: {args.output}')
    for key, place in data['places'].items():
        print(f'{key}: road {place["roadId"]}, access distance {place["accessDistance"]}')


if __name__ == '__main__':
    main()
