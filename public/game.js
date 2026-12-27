(() => {
  'use strict';

  const core = window.CityHeatCore;
  const mapData = window.NORDHAUSEN_MAP;
  const canvas = document.getElementById('gameCanvas');
  if (!core || !mapData || !canvas) return;
  const MAP_ZOOM = mapData.zoom || 1;
  const MISSION_INTERACTION_RANGE = 88 * MAP_ZOOM;

  const ctx = canvas.getContext('2d');
  const minimap = document.getElementById('minimap');
  const mctx = minimap.getContext('2d');
  const ui = {};
  [
    'districtName', 'wantedStars', 'clockValue', 'speedValue', 'speedUnit', 'gearValue', 'missionHint',
    'healthValue', 'healthLabel', 'healthBar', 'interactionPrompt', 'interactionText', 'toast', 'startScreen',
    'pauseScreen', 'endScreen', 'startButton', 'resumeButton', 'restartButton', 'pauseRestartButton',
    'pauseButton', 'soundButton', 'soundLabel', 'statusText', 'missionNumber', 'missionKicker',
    'missionTitle', 'missionDescription', 'missionIcon', 'routeFrom', 'routeTo', 'routeFromState',
    'routeToState', 'missionProgress', 'missionReward', 'missionTimer', 'scoreValue', 'cashValue',
    'distanceValue', 'jobsValue', 'bestTimeValue', 'mapCoordinate', 'tipText', 'endEyebrow',
    'endTitle', 'endDescription', 'endScore', 'gameFrame'
  ].forEach((id) => { ui[id] = document.getElementById(id); });

  const WORLD = { width: mapData.width, height: mapData.height };
  const CAMERA_ZOOM = 1.15;
  const ROADS = {
    width: 30 * MAP_ZOOM,
    sidewalk: 12 * MAP_ZOOM,
    segments: mapData.roads.map((road) => ({ ...road, ...core.measureRoad(road.points) }))
  };
  const missionPlace = (key) => {
    const place = mapData.places[key];
    return { x: place.x, y: place.y, label: place.label };
  };
  const MISSIONS = [
    {
      title: 'NACHTSCHICHT', kicker: 'LIEFERUNG / PRIORITÄT', icon: '↗', reward: 500, time: 120,
      description: 'Hol das Paket am Bahnhof Nordhausen und bring es sicher zum Theater.',
      pickup: missionPlace('bahnhof'),
      dropoff: missionPlace('theater')
    },
    {
      title: 'GOLDENE STUNDE', kicker: 'EXPRESS / KEIN DETOUR', icon: 'ϟ', reward: 750, time: 120,
      description: 'Ein Fahrgast wartet am Südharz Klinikum. Bring ihn zur Hochschule Nordhausen.',
      pickup: missionPlace('klinikum'),
      dropoff: missionPlace('hochschule')
    },
    {
      title: 'LETZTE FAHRT', kicker: 'SONDERAUFTRAG / NACHT', icon: '★', reward: 1000, time: 110,
      description: 'Das letzte Paket liegt im IFA-Museum. Das Rathaus am Kornmarkt wartet.',
      pickup: missionPlace('ifa'),
      dropoff: missionPlace('rathaus')
    }
  ];
  const CAR_COLORS = ['#e76f51', '#69d9d0', '#e9c46a', '#8ecae6', '#b79ced', '#e8eddf', '#ef8354'];
  const VEHICLE_INTERACTION_RANGE = 52;
  const EXIT_SPEED_LIMIT = 25;
  const BUILDING_COLORS = ['#34434b', '#3e4b50', '#414b55', '#2e3d47', '#4b4c4b', '#354b50'];
  const BUILDING_GRID_SIZE = 160 * MAP_ZOOM;
  const controls = Object.create(null);
  const view = { w: 1280, h: 720, dpr: 1 };
  const camera = { x: mapData.spawn.x, y: mapData.spawn.y };
  let city;
  let cityLayer;
  let minimapLayer;
  const vehicleSprites = new Map();
  const VEHICLE_SPRITE_BOUNDS = { x: -35, y: -24, w: 70, h: 48 };
  const VEHICLE_SPRITE_SCALE = 4;
  let rainDrops = [];
  let weatherTime = 0;
  const feedback = core.createFeedback();
  const FEEDBACK_TIERS = {
    small: { trauma: 0.15, hitStop: 0 },
    medium: { trauma: 0.35, hitStop: 0.05 },
    large: { trauma: 0.85, hitStop: 0.12 }
  };
  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let traffic = [];
  let pedestrians = [];
  let police = [];
  let particles = [];
  let skidMarks = [];
  let car = makeCar();
  let player = makePlayer(car.x, car.y, car.angle);
  let inCar = true;
  let state = 'menu';
  let missionIndex = 0;
  let missionPhase = 'pickup';
  let missionTime = MISSIONS[0].time;
  let jobsCompleted = 0;
  let score = 0;
  let cash = 0;
  let health = 100;
  let distanceDriven = 0;
  let wanted = 0;
  let wantedTimer = 0;
  let policeTimer = 0;
  let incidentCooldown = 0;
  let elapsed = 0;
  let lastFrame = performance.now();
  let hudTimer = 0;
  let toastTimer = null;
  let soundEnabled = true;
  let audio = null;
  let bestTime = readBestTime();
  let random = core.seededRandom(1997);

  function makeCar() {
    return { x: mapData.spawn.x, y: mapData.spawn.y, angle: mapData.spawn.angle, speed: 0, color: '#dff45b', radius: 17, onRoad: true };
  }

  function makePlayer(x, y, angle) {
    return {
      x, y, angle, radius: 6, phase: 0, moving: false,
      color: '#dff45b', skin: '#e7c39e', hair: '#2b211d', pants: '#17242d', accessory: 'bag'
    };
  }

  function activeActor() {
    return inCar ? car : player;
  }

  function readBestTime() {
    try {
      const value = Number(localStorage.getItem('city-heat-best-time'));
      return value > 0 ? value : null;
    } catch (error) {
      return null;
    }
  }

  function saveBestTime() {
    if (bestTime === null || elapsed < bestTime) {
      bestTime = elapsed;
      try { localStorage.setItem('city-heat-best-time', String(bestTime)); } catch (error) { return; }
    }
  }

  function buildCity() {
    const detailRandom = core.seededRandom(4242);
    const signColors = ['#69d9d0', '#ff5c8a', '#dff45b', '#8ecae6', '#ff6445'];
    const buildings = mapData.buildings.map((building, index) => ({
      ...building,
      color: BUILDING_COLORS[Math.floor(detailRandom() * BUILDING_COLORS.length)],
      roof: detailRandom() > 0.5 ? '#53616a' : '#46545b',
      unit: building.w > 35 && building.h > 28 && detailRandom() > 0.35,
      lit: detailRandom() > 0.45,
      variant: Math.floor(detailRandom() * 4),
      code: `B${String(index + 1).padStart(2, '0')}`
    }));
    const buildingGrid = new Map();
    buildings.forEach((building) => {
      const minX = Math.floor(building.x / BUILDING_GRID_SIZE);
      const maxX = Math.floor((building.x + building.w) / BUILDING_GRID_SIZE);
      const minY = Math.floor(building.y / BUILDING_GRID_SIZE);
      const maxY = Math.floor((building.y + building.h) / BUILDING_GRID_SIZE);
      for (let cellX = minX; cellX <= maxX; cellX += 1) {
        for (let cellY = minY; cellY <= maxY; cellY += 1) {
          const key = `${cellX}/${cellY}`;
          if (!buildingGrid.has(key)) buildingGrid.set(key, []);
          buildingGrid.get(key).push(building);
        }
      }
    });
    const blocks = buildings.filter((building, index) => index % 2 === 0 && building.w > 45 && building.h > 35).map((building) => ({
      x: building.x - 3, y: building.y - 3, w: building.w + 6, h: building.h + 6
    }));
    const parks = mapData.parks.map((park, index) => ({ ...park, variant: index % 3 }));
    const lights = [];
    for (const road of ROADS.segments) {
      if (!['trunk', 'primary', 'secondary', 'tertiary'].includes(road.highway) || road.length < 180) continue;
      const count = core.clamp(Math.floor(road.length / 300), 1, 3);
      for (let index = 1; index <= count; index += 1) {
        const point = core.pointAlongRoad(road, road.length * index / (count + 1));
        const side = index % 2 === 0 ? 1 : -1;
        const offset = road.width / 2 + 8;
        lights.push({
          x: point.x - Math.sin(point.angle) * offset * side,
          y: point.y + Math.cos(point.angle) * offset * side
        });
      }
      if (lights.length >= 420) break;
    }
    const neonSigns = [];
    buildings.forEach((building) => {
      if (neonSigns.length >= 60 || !building.name || building.w < 20 || building.h < 16 || detailRandom() < 0.82) return;
      const text = building.name.toUpperCase().slice(0, 20);
      const sign = {
        x: building.x + building.w / 2,
        y: building.y + building.h - 8,
        text,
        color: signColors[Math.floor(detailRandom() * signColors.length)],
        phase: detailRandom() * core.TAU,
        width: core.clamp(text.length * 6 + 12, 42, 132)
      };
      building.sign = sign;
      neonSigns.push(sign);
    });
    return {
      buildings,
      buildingGrid,
      blocks,
      parks,
      water: mapData.water,
      waterways: mapData.waterways,
      railways: mapData.railways,
      trees: mapData.trees,
      lights,
      neonSigns
    };
  }

  function nearbyBuildings(x, y, radius = 0) {
    const minX = Math.floor((x - radius) / BUILDING_GRID_SIZE);
    const maxX = Math.floor((x + radius) / BUILDING_GRID_SIZE);
    const minY = Math.floor((y - radius) / BUILDING_GRID_SIZE);
    const maxY = Math.floor((y + radius) / BUILDING_GRID_SIZE);
    const found = new Set();
    for (let cellX = minX; cellX <= maxX; cellX += 1) {
      for (let cellY = minY; cellY <= maxY; cellY += 1) {
        const cell = city.buildingGrid.get(`${cellX}/${cellY}`);
        if (cell) cell.forEach((building) => found.add(building));
      }
    }
    return found;
  }

  function syncRoadActor(actor, lateralOffset = 0) {
    const point = core.pointAlongRoad(actor.road, actor.offset);
    actor.x = point.x - Math.sin(point.angle) * lateralOffset;
    actor.y = point.y + Math.cos(point.angle) * lateralOffset;
    actor.angle = core.normalizeAngle(point.angle + (actor.direction < 0 ? Math.PI : 0));
  }

  function advanceRoadActor(actor, amount, lateralOffset = 0) {
    const next = core.advanceRoadOffset(actor.road, actor.offset, actor.direction, amount);
    actor.offset = next.offset;
    actor.direction = next.direction;
    syncRoadActor(actor, lateralOffset);
  }

  function createTraffic() {
    const rng = core.seededRandom(77);
    const routes = ROADS.segments.filter((road) => road.length >= 220 && road.highway !== 'living_street');
    const vehicles = [];
    for (let i = 0; i < 16; i += 1) {
      const road = routes[(i * 7) % routes.length];
      const vehicle = {
        road,
        offset: rng() * road.length,
        direction: rng() > 0.5 ? 1 : -1,
        speed: 42 + rng() * 48,
        color: CAR_COLORS[i % CAR_COLORS.length], radius: 15, police: false
      };
      syncRoadActor(vehicle);
      vehicles.push(vehicle);
    }
    return vehicles;
  }

  function createPedestrians() {
    const rng = core.seededRandom(1997 + 11);
    const routes = ROADS.segments.filter((road) => road.length >= 140);
    const people = [];
    for (let i = 0; i < 28; i += 1) {
      const road = routes[(i * 11) % routes.length];
      const person = {
        road,
        offset: rng() * road.length,
        side: rng() > 0.5 ? 1 : -1,
        direction: rng() > 0.5 ? 1 : -1,
        speed: 12 + rng() * 15, phase: rng() * core.TAU,
        color: ['#e8d7b5', '#e76f51', '#69d9d0', '#c4b5fd'][i % 4],
        skin: ['#e7c39e', '#c98e68', '#8d5f45', '#f0d2b4'][i % 4],
        hair: ['#2b211d', '#6b4a2f', '#c49a55', '#171a1d'][i % 4],
        pants: ['#26343a', '#3d4654', '#514638', '#1d2b33'][i % 4],
        accessory: i % 5 === 0 ? 'bag' : (i % 4 === 0 ? 'hat' : null),
        active: true
      };
      syncRoadActor(person, person.side * (road.width / 2 + 7));
      people.push(person);
    }
    return people;
  }

  function resetGame() {
    random = core.seededRandom(1997);
    car = makeCar();
    player = makePlayer(car.x, car.y, car.angle);
    inCar = true;
    camera.x = car.x;
    camera.y = car.y;
    traffic = createTraffic();
    pedestrians = createPedestrians();
    police = [];
    particles = [];
    skidMarks = [];
    feedback.reset();
    missionIndex = 0;
    missionPhase = 'pickup';
    missionTime = MISSIONS[0].time;
    jobsCompleted = 0;
    score = 0;
    cash = 0;
    health = 100;
    distanceDriven = 0;
    wanted = 0;
    wantedTimer = 0;
    policeTimer = 0;
    incidentCooldown = 0;
    elapsed = 0;
    clearControls();
    updateHUD();
  }

  function startGame() {
    resetGame();
    state = 'playing';
    ui.startScreen.hidden = true;
    ui.pauseScreen.hidden = true;
    ui.endScreen.hidden = true;
    initAudio();
    playBlip(440, 0.08);
    showToast('NORDHAUSEN // SCHICHT BEGINNT // ERSTER JOB IST MARKIERT');
    canvas.focus({ preventScroll: true });
    updateHUD();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      ui.pauseScreen.hidden = false;
      clearControls();
    } else if (state === 'paused') {
      state = 'playing';
      ui.pauseScreen.hidden = true;
      canvas.focus({ preventScroll: true });
    }
    updateHUD();
  }

  function endGame(won) {
    if (state === 'won' || state === 'gameover') return;
    state = won ? 'won' : 'gameover';
    if (!won) triggerFeedback('large');
    clearControls();
    if (won) saveBestTime();
    ui.endEyebrow.textContent = won ? 'SCHICHT / ABGESCHLOSSEN' : (inCar ? 'FAHRZEUG / AUSSER BETRIEB' : 'SPIELER / AUSSER BETRIEB');
    ui.endTitle.innerHTML = won ? 'STADT<br><em>GEHÖRT DIR.</em>' : 'GAME<br><em>OVER.</em>';
    ui.endDescription.textContent = won
      ? 'Drei Lieferungen. Ein legendärer Wagen.'
      : (inCar ? 'Die Stadt ist hart. Dein nächster Wagen wartet schon.' : 'Die Stadt ist hart. Beim nächsten Mal bleibst du besser in Bewegung.');
    ui.endScore.textContent = formatScore(score);
    ui.endScreen.hidden = false;
    updateHUD();
  }

  function currentMission() {
    return MISSIONS[missionIndex];
  }

  function currentTarget() {
    const mission = currentMission();
    return missionPhase === 'pickup' ? mission.pickup : mission.dropoff;
  }

  function handleAction() {
    if (state === 'menu' || state === 'won' || state === 'gameover') {
      startGame();
      return;
    }
    if (state !== 'playing') return;
    const actor = activeActor();
    const target = currentTarget();
    if (core.distance(actor.x, actor.y, target.x, target.y) <= MISSION_INTERACTION_RANGE) {
      handleMissionAction();
      return;
    }
    if (inCar) {
      exitCar();
      return;
    }
    if (core.distance(player.x, player.y, car.x, car.y) <= VEHICLE_INTERACTION_RANGE) {
      enterCar();
      return;
    }
    showToast('KEIN JOB ODER FAHRZEUG IN REICHWEITE');
  }

  function handleMissionAction() {
    if (missionPhase === 'pickup') {
      missionPhase = 'dropoff';
      score += 150;
      triggerFeedback('medium', { hitStop: false });
      playBlip(660, 0.12);
      showToast(`PAKET AN BOARD // NEUES ZIEL: ${currentMission().dropoff.label}`);
    } else {
      completeMission();
    }
    updateHUD();
  }

  function exitCar() {
    if (Math.abs(car.speed) > EXIT_SPEED_LIMIT) {
      showToast('ZUM AUSSTEIGEN ERST ANHALTEN');
      return;
    }
    const positions = [1, -1].map((side) => core.vehicleExitPosition(car, side));
    const position = positions.find((candidate) => !exitPositionBlocked(candidate));
    if (!position) {
      showToast('KEIN FREIER PLATZ ZUM AUSSTEIGEN');
      return;
    }
    player.x = position.x;
    player.y = position.y;
    player.angle = car.angle;
    player.phase = 0;
    player.moving = false;
    car.speed = 0;
    inCar = false;
    clearControls();
    playBlip(330, 0.08);
    showToast('AUSGESTIEGEN // WASD ZUM GEHEN // E AM AUTO ZUM EINSTEIGEN');
    updateHUD();
  }

  function exitPositionBlocked(position) {
    if (position.x < 25 || position.x > WORLD.width - 25 || position.y < 25 || position.y > WORLD.height - 25) return true;
    if (core.isOnRoad(position.x, position.y, ROADS)) return false;
    return [...nearbyBuildings(position.x, position.y, player.radius + 1)].some((building) => core.circleIntersectsRect(position.x, position.y, player.radius + 1, building));
  }

  function enterCar() {
    inCar = true;
    car.speed = 0;
    player.moving = false;
    clearControls();
    playBlip(440, 0.08);
    showToast('EINGESTIEGEN // WASD ZUM FAHREN // E ZUM AUSSTEIGEN');
    updateHUD();
  }

  function completeMission() {
    const finished = currentMission();
    const timeBonus = Math.round(missionTime * 5);
    cash += finished.reward;
    score += finished.reward + timeBonus;
    jobsCompleted += 1;
    triggerFeedback('medium', { hitStop: false });
    playBlip(880, 0.18);
    if (jobsCompleted >= MISSIONS.length) {
      endGame(true);
      return;
    }
    showToast(`JOB GESCHAFFT // + $ ${finished.reward} // NÄCHSTER AUFTRAG`);
    missionIndex += 1;
    missionPhase = 'pickup';
    missionTime = currentMission().time;
    wanted = Math.max(0, wanted - 1);
  }

  function failMission() {
    missionPhase = 'pickup';
    missionTime = currentMission().time;
    health = Math.max(1, health - 8);
    showToast('ZEIT ABGELAUFEN // JOB NEU GESTARTET');
    playBlip(150, 0.2);
  }

  function showToast(message) {
    ui.toast.textContent = message;
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 2800);
  }

  function formatScore(value) {
    return String(Math.max(0, Math.round(value))).padStart(6, '0');
  }

  function clearControls() {
    Object.keys(controls).forEach((key) => { controls[key] = false; });
    document.querySelectorAll('[data-control]').forEach((button) => button.classList.remove('pressed'));
  }

  function registerIncident(message, amount = 1) {
    if (incidentCooldown > 0 || state !== 'playing') return;
    incidentCooldown = 1.4;
    wanted = core.clamp(wanted + amount, 0, 5);
    wantedTimer = 0;
    score = Math.max(0, score - 40);
    showToast(`${message} // FAHNDUNG ${wanted > 0 ? '+ ' + amount : ''}`);
    playBlip(110, 0.15);
  }

  function triggerFeedback(tier, options = {}) {
    const bundle = FEEDBACK_TIERS[tier];
    if (!bundle) return;
    feedback.addTrauma(bundle.trauma);
    if (bundle.hitStop > 0 && options.hitStop !== false) feedback.hitStop(bundle.hitStop);
  }

  function damagePlayer(amount) {
    if (state !== 'playing') return;
    health = Math.max(0, health - amount);
    if (health <= 0) endGame(false);
  }

  function resolveBuildingCollisions(vehicle) {
    let hit = false;
    const buildings = core.isOnRoad(vehicle.x, vehicle.y, ROADS) ? [] : nearbyBuildings(vehicle.x, vehicle.y, vehicle.radius * 2);
    for (let pass = 0; pass < 2; pass += 1) {
      for (const building of buildings) {
        const resolution = core.resolveCircleRect(vehicle.x, vehicle.y, vehicle.radius, building);
        if (resolution) {
          vehicle.x = resolution.x;
          vehicle.y = resolution.y;
          hit = true;
        }
      }
    }
    const boundedX = core.clamp(vehicle.x, 25, WORLD.width - 25);
    const boundedY = core.clamp(vehicle.y, 25, WORLD.height - 25);
    if (boundedX !== vehicle.x || boundedY !== vehicle.y) hit = true;
    vehicle.x = boundedX;
    vehicle.y = boundedY;
    return hit;
  }

  function updateCar(dt) {
    const previousX = car.x;
    const previousY = car.y;
    const next = core.steppedCar(car, controls, dt, ROADS);
    car.x = next.x;
    car.y = next.y;
    car.angle = next.angle;
    car.speed = next.speed;
    car.onRoad = next.onRoad;
    const hit = resolveBuildingCollisions(car);
    if (hit) {
      if (Math.abs(car.speed) > 115) {
        triggerFeedback('medium');
        damagePlayer(5);
        spawnParticles(car.x, car.y, '#ffcf70', 8);
        registerIncident('CRASH', 1);
      } else if (Math.abs(car.speed) > 60) {
        triggerFeedback('small');
      }
      car.speed *= -0.18;
    }
    const travelled = core.distance(previousX, previousY, car.x, car.y);
    distanceDriven += travelled;
    if (Math.abs(car.speed) > 45 && travelled > 0) score += travelled * 0.012;
    if (controls.handbrake && Math.abs(car.speed) > 85 && car.onRoad) {
      const rearX = car.x - Math.cos(car.angle) * 18;
      const rearY = car.y - Math.sin(car.angle) * 18;
      skidMarks.push({ x: rearX, y: rearY, angle: car.angle, life: 4 });
      if (skidMarks.length > 180) skidMarks.shift();
      if (random() > 0.35) spawnSmoke(rearX, rearY);
    }
    for (const person of pedestrians) {
      if (!person.active) continue;
      if (core.distance(car.x, car.y, person.x, person.y) < 25 && Math.abs(car.speed) > 45) {
        person.active = false;
        person.respawn = 4;
        car.speed *= 0.72;
        triggerFeedback('medium', { hitStop: false });
        registerIncident('VORSICHT, FUSSGÄNGER', 1);
      }
    }
    for (const vehicle of traffic) {
      const collision = core.resolveCirclePair(car, vehicle, 1);
      if (!collision) continue;
      car.x = collision.ax;
      car.y = collision.ay;
      car.speed *= -0.22;
      vehicle.speed *= 0.72;
      resolveBuildingCollisions(car);
      if (incidentCooldown <= 0) {
        triggerFeedback('medium');
        damagePlayer(7);
        spawnParticles(car.x, car.y, '#ff6445', 10);
        registerIncident('VERKEHRSUNFALL', 1);
      }
    }
  }

  function updatePlayer(dt) {
    const next = core.steppedPerson(player, controls, dt);
    player.x = next.x;
    player.y = next.y;
    player.angle = next.angle;
    player.phase = next.phase;
    player.moving = next.moving;
    resolveBuildingCollisions(player);
    const obstacles = [car, ...traffic];
    for (const vehicle of obstacles) {
      const collision = core.resolveCirclePair(player, vehicle, 1);
      if (!collision) continue;
      player.x = collision.ax;
      player.y = collision.ay;
      resolveBuildingCollisions(player);
    }
  }

  function updateTraffic(dt) {
    for (const vehicle of traffic) {
      advanceRoadActor(vehicle, vehicle.speed * dt);
    }
  }

  function updatePedestrians(dt) {
    for (const person of pedestrians) {
      const lateralOffset = person.side * (person.road.width / 2 + 7);
      if (!person.active) {
        person.respawn -= dt;
        if (person.respawn <= 0) {
          person.active = true;
          person.offset = random() * person.road.length;
          person.direction = random() > 0.5 ? 1 : -1;
          syncRoadActor(person, lateralOffset);
        }
        continue;
      }
      person.phase += dt * 5;
      advanceRoadActor(person, person.speed * dt, lateralOffset);
    }
  }

  function spawnPolice() {
    const actor = activeActor();
    const majorRoads = ROADS.segments.filter((road) => ['trunk', 'primary', 'secondary', 'tertiary'].includes(road.highway) && road.length > 250);
    const routes = majorRoads.length > 0 ? majorRoads : ROADS.segments;
    const points = [];
    routes.forEach((road) => {
      [0.2, 0.5, 0.8].forEach((fraction) => {
        const point = core.pointAlongRoad(road, road.length * fraction);
        const distance = core.distance(point.x, point.y, actor.x, actor.y);
        if (distance >= 300 && distance <= 850) points.push({ x: point.x, y: point.y, distance });
      });
    });
    points.sort((a, b) => a.distance - b.distance);
    const fallback = routes.map((road) => {
      const point = core.pointAlongRoad(road, road.length / 2);
      return { x: point.x, y: point.y, distance: core.distance(point.x, point.y, actor.x, actor.y) };
    }).sort((a, b) => a.distance - b.distance);
    const candidates = points.length > 0 ? points : fallback;
    const point = candidates[Math.floor(random() * Math.min(4, candidates.length))];
    const angle = Math.atan2(actor.y - point.y, actor.x - point.x);
    police.push({ x: point.x, y: point.y, angle, speed: 85, radius: 16, color: '#e8eddf', police: true, flash: 0, cooldown: 0 });
    showToast('POLIZEI IST UNTERWEGS // BLEIB IN BEWEGUNG');
  }

  function updatePolice(dt) {
    incidentCooldown = Math.max(0, incidentCooldown - dt);
    policeTimer -= dt;
    if (wanted > 0) {
      wantedTimer += dt;
      if (wantedTimer > 11) {
        wanted -= 1;
        wantedTimer = 0;
        if (wanted === 0) {
          police = [];
          showToast('FAHNDUNG BEENDET // DU BIST WIEDER SAUBER');
        } else {
          showToast('FAHNDUNG LÄSST NACH // WEITER FAHREN');
        }
      }
      if (police.length < Math.min(3, wanted) && policeTimer <= 0) {
        spawnPolice();
        policeTimer = 4;
      }
    } else {
      police = [];
    }
    for (let index = 0; index < police.length; index += 1) {
      const officer = police[index];
      officer.flash += dt * 8;
      officer.cooldown = Math.max(0, officer.cooldown - dt);
      const actor = activeActor();
      const distanceToActor = core.distance(officer.x, officer.y, actor.x, actor.y);
      const lead = inCar ? core.clamp(distanceToActor / 520, 0, 0.42) : 0;
      const targetX = actor.x + (inCar ? Math.cos(car.angle) * car.speed * lead : 0);
      const targetY = actor.y + (inCar ? Math.sin(car.angle) * car.speed * lead : 0);
      let desiredX = targetX - officer.x;
      let desiredY = targetY - officer.y;
      const desiredLength = Math.hypot(desiredX, desiredY) || 1;
      desiredX /= desiredLength;
      desiredY /= desiredLength;
      const lookAhead = 32 + officer.speed * 0.2;
      const aheadX = officer.x + Math.cos(officer.angle) * lookAhead;
      const aheadY = officer.y + Math.sin(officer.angle) * lookAhead;
      for (const building of core.isOnRoad(aheadX, aheadY, ROADS) ? [] : nearbyBuildings(aheadX, aheadY, officer.radius + 9)) {
        if (!core.circleIntersectsRect(aheadX, aheadY, officer.radius + 9, building)) continue;
        const nearestX = core.clamp(aheadX, building.x, building.x + building.w);
        const nearestY = core.clamp(aheadY, building.y, building.y + building.h);
        let awayX = aheadX - nearestX;
        let awayY = aheadY - nearestY;
        let awayLength = Math.hypot(awayX, awayY);
        if (awayLength < 0.001) {
          awayX = officer.x - (building.x + building.w / 2);
          awayY = officer.y - (building.y + building.h / 2);
          awayLength = Math.hypot(awayX, awayY);
        }
        if (awayLength < 0.001) {
          awayX = -desiredY;
          awayY = desiredX;
          awayLength = 1;
        }
        desiredX += awayX / awayLength * 3;
        desiredY += awayY / awayLength * 3;
      }
      const targetAngle = Math.atan2(desiredY, desiredX);
      const turnRate = 3 + wanted * 0.15;
      const turn = core.clamp(core.angleDifference(officer.angle, targetAngle), -turnRate * dt, turnRate * dt);
      officer.angle = core.normalizeAngle(officer.angle + turn);
      const maxSpeed = core.policeSpeedLimit(core.isOnRoad(officer.x, officer.y, ROADS));
      const acceleration = distanceToActor < 52 ? -280 : (distanceToActor > 450 ? 230 : 195);
      officer.speed = core.clamp(officer.speed + acceleration * dt, 0, maxSpeed);
      officer.x += Math.cos(officer.angle) * officer.speed * dt;
      officer.y += Math.sin(officer.angle) * officer.speed * dt;
      if (resolveBuildingCollisions(officer)) officer.speed *= 0.5;
      for (let otherIndex = index + 1; otherIndex < police.length; otherIndex += 1) {
        const other = police[otherIndex];
        const separation = core.resolveCirclePair(officer, other);
        if (!separation) continue;
        officer.x = separation.ax;
        officer.y = separation.ay;
        other.x = separation.bx;
        other.y = separation.by;
        officer.speed *= 0.65;
        other.speed *= 0.65;
        resolveBuildingCollisions(officer);
        resolveBuildingCollisions(other);
      }
      const impact = Math.abs(officer.speed) + (inCar ? Math.abs(car.speed) * 0.35 : 0);
      let collision = core.resolveCirclePair(actor, officer, inCar ? 0.35 : 0.8);
      if (!collision) continue;
      actor.x = collision.ax;
      actor.y = collision.ay;
      officer.x = collision.bx;
      officer.y = collision.by;
      resolveBuildingCollisions(actor);
      resolveBuildingCollisions(officer);
      if (inCar) {
        collision = core.resolveCirclePair(car, officer, 0);
        if (collision) {
          officer.x = collision.bx;
          officer.y = collision.by;
          resolveBuildingCollisions(officer);
        }
        car.speed *= 0.62;
      }
      officer.speed *= -0.22;
      if (officer.cooldown <= 0 && impact > 18) {
        officer.cooldown = 0.9;
        triggerFeedback(impact > 140 ? 'large' : 'medium');
        damagePlayer(Math.round(core.clamp(4 + impact * 0.025, 4, 12)));
        spawnParticles(actor.x, actor.y, '#6ba8ff', 9);
        registerIncident('POLIZEIKONTAKT', 1);
      }
    }
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * core.TAU;
      const speed = 25 + random() * 110;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color, life: 0.35 + random() * 0.45, size: 2 + random() * 3 });
    }
  }

  function spawnSmoke(x, y) {
    const life = 0.65 + random() * 0.45;
    particles.push({
      x: x + (random() - 0.5) * 8, y: y + (random() - 0.5) * 8,
      vx: (random() - 0.5) * 28, vy: (random() - 0.5) * 28,
      color: '#b8c5ca', life, maxLife: life, size: 4 + random() * 4,
      growth: 10 + random() * 8, kind: 'smoke'
    });
  }

  function updateParticles(dt) {
    particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.94;
      particle.vy *= 0.94;
      if (particle.kind === 'smoke') particle.size += particle.growth * dt;
      particle.life -= dt;
    });
    particles = particles.filter((particle) => particle.life > 0);
    skidMarks.forEach((mark) => { mark.life -= dt; });
    skidMarks = skidMarks.filter((mark) => mark.life > 0);
  }

  function updateCamera(dt) {
    const amount = 1 - Math.pow(0.001, dt);
    const actor = activeActor();
    const lookAhead = inCar ? Math.min(100, Math.abs(car.speed) * 0.25) : 0;
    camera.x = core.lerp(camera.x, actor.x + Math.cos(actor.angle) * lookAhead, amount);
    camera.y = core.lerp(camera.y, actor.y + Math.sin(actor.angle) * lookAhead, amount);
    const halfW = view.w / 2;
    const halfH = view.h / 2;
    camera.x = view.w >= WORLD.width ? WORLD.width / 2 : core.clamp(camera.x, halfW, WORLD.width - halfW);
    camera.y = view.h >= WORLD.height ? WORLD.height / 2 : core.clamp(camera.y, halfH, WORLD.height - halfH);
  }

  function update(dt) {
    elapsed += dt;
    missionTime -= dt;
    if (missionTime <= 0) failMission();
    if (inCar) updateCar(dt);
    else updatePlayer(dt);
    if (state !== 'playing') return;
    updateTraffic(dt);
    updatePedestrians(dt);
    updatePolice(dt);
    updateParticles(dt);
    updateCamera(dt);
    updateAudio();
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    view.w = Math.max(1, rect.width / CAMERA_ZOOM);
    view.h = Math.max(1, rect.height / CAMERA_ZOOM);
    view.dpr = Math.min(2, window.devicePixelRatio || 1) * CAMERA_ZOOM;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    ctx.imageSmoothingEnabled = false;
    createRain();
    updateCamera(1);
  }

  function createRain() {
    const count = reducedMotion ? 0 : Math.round(core.clamp((view.w * view.h) / 9500, 32, 105));
    const rng = core.seededRandom(2026);
    rainDrops = Array.from({ length: count }, () => ({
      x: rng() * view.w,
      y: rng() * view.h,
      length: 8 + rng() * 14,
      speed: 420 + rng() * 360,
      drift: 40 + rng() * 50,
      alpha: 0.08 + rng() * 0.16
    }));
  }

  function updateWeather(dt) {
    weatherTime += dt;
    rainDrops.forEach((drop) => {
      drop.y += drop.speed * dt;
      drop.x += drop.drift * dt;
      if (drop.y > view.h + 25) {
        drop.y = -25;
        drop.x = (drop.x * 1.37 + 71) % Math.max(1, view.w);
      }
      if (drop.x > view.w + 25) drop.x = -25;
    });
  }

  function screenPosition(x, y) {
    return { x: x - camera.x + view.w / 2, y: y - camera.y + view.h / 2 };
  }

  function visible(x, y, margin = 100) {
    const point = screenPosition(x, y);
    return point.x > -margin && point.x < view.w + margin && point.y > -margin && point.y < view.h + margin;
  }

  function roundedRect(context, x, y, w, h, radius) {
    const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h - r);
    context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    context.lineTo(x + r, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function buildCityLayer() {
    cityLayer = document.createElement('canvas');
    cityLayer.width = WORLD.width;
    cityLayer.height = WORLD.height;
    const layer = cityLayer.getContext('2d');
    layer.imageSmoothingEnabled = false;
    paintGround(layer);
    city.blocks.forEach((block) => drawSidewalk(block, layer));
    city.parks.forEach((park) => drawPark(park, layer));
    drawWaterAreas(layer);
    drawWaterways(layer);
    city.buildings.forEach((building) => drawBuilding(building, layer));
    drawNeonBoards(layer);
    drawRailways(layer);
    drawRoads(layer);
    city.trees.forEach((tree) => drawTree(tree, layer));
    drawStreetLights(layer);
    drawDistrictLabels(layer);
    layer.strokeStyle = '#718078';
    layer.lineWidth = 5;
    layer.strokeRect(3, 3, WORLD.width - 6, WORLD.height - 6);
  }

  function paintGround(context) {
    context.fillStyle = '#162a24';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    const rng = core.seededRandom(808);
    for (let i = 0; i < 2200; i += 1) {
      const x = rng() * WORLD.width;
      const y = rng() * WORLD.height;
      context.fillStyle = rng() > 0.48 ? '#214034' : '#10231e';
      context.globalAlpha = 0.2 + rng() * 0.28;
      context.fillRect(x, y, 1 + rng() * 4, 1 + rng() * 3);
    }
    context.globalAlpha = 1;
  }

  function drawSidewalk(block, context) {
    context.save();
    context.fillStyle = '#4b5655';
    context.fillRect(block.x, block.y, block.w, block.h);
    context.beginPath();
    context.rect(block.x, block.y, block.w, block.h);
    context.clip();
    context.strokeStyle = '#35434388';
    context.lineWidth = 1;
    for (let x = block.x + 14; x < block.x + block.w; x += 18) {
      context.beginPath(); context.moveTo(x, block.y); context.lineTo(x, block.y + block.h); context.stroke();
    }
    for (let y = block.y + 14; y < block.y + block.h; y += 18) {
      context.beginPath(); context.moveTo(block.x, y); context.lineTo(block.x + block.w, y); context.stroke();
    }
    context.restore();
    context.strokeStyle = '#758078';
    context.lineWidth = 2;
    context.strokeRect(block.x + 1, block.y + 1, block.w - 2, block.h - 2);
    context.strokeStyle = '#252f33';
    context.strokeRect(block.x - 2, block.y - 2, block.w + 4, block.h + 4);
  }

  function drawPark(park, context) {
    const gradient = context.createLinearGradient(park.x, park.y, park.x + park.w, park.y + park.h);
    gradient.addColorStop(0, '#285740');
    gradient.addColorStop(1, '#173d31');
    context.fillStyle = gradient;
    tracePolygon(context, park.points);
    context.fill();
    context.strokeStyle = '#789077';
    context.lineWidth = 9;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(park.x + 7, park.y + park.h * 0.62);
    context.quadraticCurveTo(park.x + park.w * 0.45, park.y + park.h * 0.35, park.x + park.w - 7, park.y + park.h * 0.55);
    context.stroke();
    context.strokeStyle = '#a0a17b';
    context.lineWidth = 2;
    context.stroke();
    if (park.variant === 0 && park.w > 90 && park.h > 80) {
      context.fillStyle = '#1b4651';
      context.beginPath();
      context.ellipse(park.x + park.w * 0.68, park.y + park.h * 0.28, park.w * 0.2, park.h * 0.13, -0.2, 0, core.TAU);
      context.fill();
      context.strokeStyle = '#4f8b8c';
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(park.x + park.w * 0.65, park.y + park.h * 0.25, park.w * 0.11, park.h * 0.05, -0.2, 0, Math.PI);
      context.stroke();
    } else {
      context.fillStyle = '#6f4f35';
      context.fillRect(park.x + 15, park.y + 15, 18, 5);
      context.fillRect(park.x + 18, park.y + 20, 3, 5);
      context.fillRect(park.x + 28, park.y + 20, 3, 5);
    }
    context.lineCap = 'butt';
  }

  function drawWorld() {
    ctx.fillStyle = '#101d1b';
    ctx.fillRect(0, 0, view.w, view.h);
    if (!cityLayer) return;
    const left = camera.x - view.w / 2;
    const top = camera.y - view.h / 2;
    const sourceX = core.clamp(Math.floor(left), 0, WORLD.width - 1);
    const sourceY = core.clamp(Math.floor(top), 0, WORLD.height - 1);
    const width = Math.min(WORLD.width - sourceX, Math.ceil(view.w + 3));
    const height = Math.min(WORLD.height - sourceY, Math.ceil(view.h + 3));
    if (width <= 0 || height <= 0) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cityLayer, sourceX, sourceY, width, height, sourceX - left, sourceY - top, width, height);
  }

  function traceLine(context, points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) context.lineTo(points[index][0], points[index][1]);
  }

  function tracePolygon(context, points) {
    traceLine(context, points);
    context.closePath();
  }

  function drawWaterAreas(context) {
    city.water.forEach((area) => {
      tracePolygon(context, area.points);
      context.fillStyle = '#174653';
      context.fill();
      context.strokeStyle = '#3d7480';
      context.lineWidth = 2;
      context.stroke();
    });
  }

  function drawWaterways(context) {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    city.waterways.forEach((waterway) => {
      traceLine(context, waterway.points);
      context.strokeStyle = '#153b49';
      context.lineWidth = waterway.width + 4;
      context.stroke();
      traceLine(context, waterway.points);
      context.strokeStyle = '#2d6572';
      context.lineWidth = waterway.width;
      context.stroke();
    });
    context.restore();
  }

  function drawRailways(context) {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    city.railways.forEach((railway) => {
      traceLine(context, railway.points);
      context.strokeStyle = '#111a20';
      context.lineWidth = 8;
      context.stroke();
      traceLine(context, railway.points);
      context.strokeStyle = '#77817e';
      context.lineWidth = 5;
      context.stroke();
      traceLine(context, railway.points);
      context.strokeStyle = '#202a30';
      context.lineWidth = 2;
      context.stroke();
    });
    context.restore();
  }

  function drawRoads(context) {
    const rank = { living_street: 0, residential: 0, unclassified: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5 };
    const roads = [...ROADS.segments].sort((a, b) => rank[a.highway] - rank[b.highway]);
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    roads.forEach((road) => {
      traceLine(context, road.points);
      context.strokeStyle = '#596563';
      context.lineWidth = road.width + ROADS.sidewalk;
      context.stroke();
    });
    roads.forEach((road) => {
      traceLine(context, road.points);
      context.strokeStyle = '#111c25';
      context.lineWidth = road.width + 4;
      context.stroke();
    });
    roads.forEach((road) => {
      traceLine(context, road.points);
      context.strokeStyle = rank[road.highway] >= 3 ? '#303c47' : '#29353f';
      context.lineWidth = road.width;
      context.stroke();
    });
    context.strokeStyle = '#d8c86c88';
    context.lineWidth = 1.5;
    context.setLineDash([18, 16]);
    roads.filter((road) => rank[road.highway] >= 2).forEach((road) => {
      traceLine(context, road.points);
      context.stroke();
    });
    context.setLineDash([]);
    roads.forEach((road, index) => {
      if (rank[road.highway] < 3 || road.length < 300 || index % 2 === 0) return;
      const point = core.pointAlongRoad(road, road.length / 2);
      const offset = road.width * 0.22;
      drawRoadArrow(context, point.x - Math.sin(point.angle) * offset, point.y + Math.cos(point.angle) * offset, point.angle);
    });
    context.font = '700 9px Courier New';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#d0d8d099';
    let labels = 0;
    roads.forEach((road) => {
      if (labels >= 90 || !road.name || rank[road.highway] < 2 || road.length < 180) return;
      const point = core.pointAlongRoad(road, road.length / 2);
      let angle = point.angle;
      if (angle > Math.PI / 2 || angle <= -Math.PI / 2) angle = core.normalizeAngle(angle + Math.PI);
      context.save();
      context.translate(point.x, point.y);
      context.rotate(angle);
      context.fillText(road.name, 0, 0, 150);
      context.restore();
      labels += 1;
    });
    context.restore();
  }

  function drawRoadArrow(context, x, y, angle) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.fillStyle = '#d7dfd488';
    context.beginPath();
    context.moveTo(15, 0);
    context.lineTo(2, -7);
    context.lineTo(2, -3);
    context.lineTo(-13, -3);
    context.lineTo(-13, 3);
    context.lineTo(2, 3);
    context.lineTo(2, 7);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawBuilding(building, context) {
    const seed = Number.parseInt(building.code.slice(1), 10) || 1;
    const rng = core.seededRandom(7319 + seed * 97);
    const x = building.x;
    const y = building.y;
    const w = building.w;
    const h = building.h;
    if (w < 28 || h < 22) {
      context.save();
      context.translate(2, 3);
      tracePolygon(context, building.points);
      context.fillStyle = '#081014';
      context.fill();
      context.restore();
      context.save();
      tracePolygon(context, building.points);
      context.fillStyle = building.color;
      context.fill();
      context.strokeStyle = 'rgba(211, 228, 222, 0.34)';
      context.lineWidth = 0.7;
      context.stroke();
      context.restore();
      return;
    }
    context.save();
    context.shadowColor = 'rgba(1, 6, 9, 0.68)';
    context.shadowBlur = 17;
    context.shadowOffsetX = 9;
    context.shadowOffsetY = 11;
    context.fillStyle = '#10191c';
    context.fillRect(x - 3, y - 3, w + 6, h + 6);
    context.shadowBlur = 0;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 0;
    const wall = context.createLinearGradient(x, y, x + w, y + h);
    wall.addColorStop(0, shiftColor(building.color, 24));
    wall.addColorStop(0.45, building.color);
    wall.addColorStop(1, shiftColor(building.color, -30));
    context.fillStyle = wall;
    context.fillRect(x - 4, y - 4, w + 8, h + 8);
    context.fillStyle = shiftColor(building.roof, -42);
    context.fillRect(x + 1, y + 1, w - 2, h - 2);
    const inset = Math.max(5, Math.min(8, Math.min(w, h) * 0.09));
    const roof = { x: x + inset, y: y + inset, w: w - inset * 2, h: h - inset * 2 };
    context.save();
    context.beginPath();
    context.rect(roof.x, roof.y, roof.w, roof.h);
    context.clip();
    const roofGradient = context.createLinearGradient(roof.x, roof.y, roof.x + roof.w, roof.y + roof.h);
    roofGradient.addColorStop(0, shiftColor(building.roof, 30));
    roofGradient.addColorStop(0.42, building.roof);
    roofGradient.addColorStop(1, shiftColor(building.roof, -30));
    context.fillStyle = roofGradient;
    context.fillRect(roof.x, roof.y, roof.w, roof.h);
    if (building.variant === 1) {
      context.lineWidth = 0.7;
      for (let seamX = roof.x + 7; seamX < roof.x + roof.w; seamX += 8) {
        context.strokeStyle = 'rgba(225, 235, 232, 0.13)';
        context.beginPath(); context.moveTo(seamX, roof.y); context.lineTo(seamX, roof.y + roof.h); context.stroke();
        context.strokeStyle = 'rgba(4, 12, 16, 0.2)';
        context.beginPath(); context.moveTo(seamX + 1, roof.y); context.lineTo(seamX + 1, roof.y + roof.h); context.stroke();
      }
    } else if (building.variant === 2) {
      context.lineWidth = 0.6;
      for (let tileY = roof.y + 5; tileY < roof.y + roof.h; tileY += 6) {
        context.strokeStyle = 'rgba(5, 12, 15, 0.24)';
        context.beginPath(); context.moveTo(roof.x, tileY); context.lineTo(roof.x + roof.w, tileY); context.stroke();
        context.strokeStyle = 'rgba(225, 230, 218, 0.08)';
        context.beginPath(); context.moveTo(roof.x, tileY + 1); context.lineTo(roof.x + roof.w, tileY + 1); context.stroke();
      }
    } else {
      context.strokeStyle = 'rgba(9, 18, 20, 0.2)';
      context.lineWidth = 1;
      for (let jointX = roof.x + 31; jointX < roof.x + roof.w; jointX += 34) {
        context.beginPath(); context.moveTo(jointX, roof.y); context.lineTo(jointX, roof.y + roof.h); context.stroke();
      }
      for (let jointY = roof.y + 29; jointY < roof.y + roof.h; jointY += 32) {
        context.beginPath(); context.moveTo(roof.x, jointY); context.lineTo(roof.x + roof.w, jointY); context.stroke();
      }
    }
    const flecks = Math.floor(core.clamp(roof.w * roof.h * 0.3, 70, 380));
    for (let i = 0; i < flecks; i += 1) {
      const light = rng() > 0.48;
      context.fillStyle = light ? 'rgba(235, 240, 226, 0.075)' : 'rgba(2, 9, 12, 0.11)';
      context.fillRect(roof.x + rng() * roof.w, roof.y + rng() * roof.h, 0.5 + rng() * 1.8, 0.4 + rng() * 1.3);
    }
    for (let i = 0; i < 6; i += 1) {
      const stainX = roof.x + rng() * roof.w;
      const stainY = roof.y + rng() * roof.h;
      const radius = 7 + rng() * Math.min(24, roof.w * 0.25);
      const stain = context.createRadialGradient(stainX, stainY, 1, stainX, stainY, radius);
      stain.addColorStop(0, 'rgba(8, 19, 18, 0.16)');
      stain.addColorStop(1, 'rgba(8, 19, 18, 0)');
      context.fillStyle = stain;
      context.beginPath(); context.arc(stainX, stainY, radius, 0, core.TAU); context.fill();
    }
    context.restore();
    context.fillStyle = 'rgba(235, 241, 229, 0.16)';
    context.fillRect(x + 3, y + 3, w - 6, 2);
    context.fillRect(x + 3, y + 3, 2, h - 6);
    context.fillStyle = 'rgba(0, 5, 9, 0.34)';
    context.fillRect(x + 3, y + h - 5, w - 6, 2);
    context.fillRect(x + w - 5, y + 3, 2, h - 6);
    context.strokeStyle = 'rgba(3, 10, 13, 0.62)';
    context.lineWidth = 1.4;
    context.strokeRect(roof.x - 0.5, roof.y - 0.5, roof.w + 1, roof.h + 1);
    context.strokeStyle = 'rgba(210, 221, 213, 0.18)';
    context.lineWidth = 0.7;
    context.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
    if (building.variant === 0 && w > 58 && h > 55) {
      drawRoofUnit(context, x + w * 0.58, y + h * 0.2, Math.min(30, w * 0.25), Math.min(22, h * 0.22));
      drawRoofUnit(context, x + w * 0.19, y + h * 0.62, Math.min(18, w * 0.17), Math.min(14, h * 0.16));
    } else if (building.variant === 1 && w > 72 && h > 62) {
      for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const skylightX = x + 16 + col * 20;
          const skylightY = y + 17 + row * 18;
          if (skylightX + 15 < x + w - 10 && skylightY + 12 < y + h - 10) {
            drawSkylight(context, skylightX, skylightY, 15, 12);
          }
        }
      }
    } else if (building.variant === 2 && w > 62 && h > 54) {
      drawSolarPanel(context, x + w * 0.16, y + h * 0.18, Math.min(34, w * 0.34), Math.min(24, h * 0.3));
      drawSolarPanel(context, x + w * 0.55, y + h * 0.18, Math.min(34, w * 0.34), Math.min(24, h * 0.3));
      drawRoofUnit(context, x + w * 0.62, y + h * 0.65, Math.min(20, w * 0.2), Math.min(15, h * 0.18));
    } else if (w > 65 && h > 60) {
      const garden = context.createLinearGradient(x + 14, y + 14, x + w * 0.5, y + h * 0.45);
      garden.addColorStop(0, '#49633d');
      garden.addColorStop(1, '#1d3b2c');
      context.fillStyle = garden;
      context.fillRect(x + 14, y + 14, w * 0.36, h * 0.28);
      for (let i = 0; i < 7; i += 1) {
        const shrubX = x + 19 + (i % 4) * 10 + rng() * 3;
        const shrubY = y + 20 + Math.floor(i / 4) * 10 + rng() * 3;
        const shrub = context.createRadialGradient(shrubX - 1, shrubY - 1, 0.5, shrubX, shrubY, 5);
        shrub.addColorStop(0, '#789060');
        shrub.addColorStop(0.45, '#45683f');
        shrub.addColorStop(1, '#1d3828');
        context.fillStyle = shrub;
        context.beginPath(); context.arc(shrubX, shrubY, 4 + rng() * 1.5, 0, core.TAU); context.fill();
      }
      drawSkylight(context, x + w * 0.62, y + h * 0.2, Math.min(22, w * 0.2), Math.min(15, h * 0.17));
    } else {
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.fillRect(x + w * 0.6 + 2, y + h * 0.22 + 3, Math.max(7, w * 0.2), Math.max(6, h * 0.17));
      const hatch = context.createLinearGradient(x + w * 0.6, y + h * 0.22, x + w * 0.8, y + h * 0.39);
      hatch.addColorStop(0, '#89918b');
      hatch.addColorStop(1, '#3d4a4c');
      context.fillStyle = hatch;
      context.fillRect(x + w * 0.6, y + h * 0.22, Math.max(7, w * 0.2), Math.max(6, h * 0.17));
      context.strokeStyle = '#c2c9bd55';
      context.strokeRect(x + w * 0.6, y + h * 0.22, Math.max(7, w * 0.2), Math.max(6, h * 0.17));
    }
    context.strokeStyle = '#182629';
    context.lineWidth = 2;
    context.beginPath(); context.moveTo(x + 11, y + h - 10); context.lineTo(x + w - 11, y + h - 10); context.stroke();
    context.strokeStyle = 'rgba(205, 216, 207, 0.22)';
    context.lineWidth = 0.6;
    context.beginPath(); context.moveTo(x + 11, y + h - 11); context.lineTo(x + w - 11, y + h - 11); context.stroke();
    if (building.lit) {
      context.shadowBlur = 7;
      context.shadowColor = '#e8d68a';
      context.fillStyle = '#f2d98d';
      for (let windowX = x + 13; windowX < x + w - 8; windowX += 21) {
        context.fillRect(windowX, y + h - 4, 9, 1.5);
      }
      context.shadowColor = '#69d9d0';
      context.fillStyle = '#8bd8d2';
      for (let windowY = y + 13; windowY < y + h - 8; windowY += 23) {
        context.fillRect(x + w - 4, windowY, 1.5, 8);
      }
      context.shadowBlur = 0;
    }
    context.fillStyle = 'rgba(5, 12, 15, 0.72)';
    context.fillRect(x + 9, y + h - 18, 25, 9);
    context.globalAlpha = 0.62;
    context.fillStyle = '#d5ddd4';
    context.font = '6px Courier New';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(building.code, x + 12, y + h - 13);
    context.restore();
  }

  function drawRoofUnit(context, x, y, w, h) {
    context.save();
    context.fillStyle = 'rgba(0, 5, 8, 0.38)';
    context.fillRect(x + 3, y + 4, w, h);
    const metal = context.createLinearGradient(x, y, x + w, y + h);
    metal.addColorStop(0, '#b5c0bf');
    metal.addColorStop(0.28, '#75858a');
    metal.addColorStop(0.7, '#485a60');
    metal.addColorStop(1, '#26383e');
    context.fillStyle = metal;
    roundedRect(context, x, y, w, h, 2);
    context.fill();
    context.strokeStyle = 'rgba(222, 231, 225, 0.42)';
    context.lineWidth = 0.8;
    context.stroke();
    const centerX = x + w / 2;
    const centerY = y + h / 2;
    const radius = Math.min(w, h) * 0.34;
    const fan = context.createRadialGradient(centerX - 2, centerY - 2, 1, centerX, centerY, radius);
    fan.addColorStop(0, '#9aa8a8');
    fan.addColorStop(0.45, '#35494f');
    fan.addColorStop(1, '#111f25');
    context.fillStyle = fan;
    context.beginPath(); context.arc(centerX, centerY, radius, 0, core.TAU); context.fill();
    for (let blade = 0; blade < 6; blade += 1) {
      context.save();
      context.translate(centerX, centerY);
      context.rotate(blade * core.TAU / 6);
      context.fillStyle = 'rgba(170, 185, 183, 0.42)';
      context.beginPath();
      context.moveTo(0, 0);
      context.quadraticCurveTo(radius * 0.85, -radius * 0.2, radius * 0.75, -radius * 0.55);
      context.quadraticCurveTo(radius * 0.25, -radius * 0.35, 0, 0);
      context.fill();
      context.restore();
    }
    context.fillStyle = '#b8c2bd';
    context.beginPath(); context.arc(centerX, centerY, Math.max(1.2, radius * 0.16), 0, core.TAU); context.fill();
    context.strokeStyle = 'rgba(5, 14, 18, 0.55)';
    context.lineWidth = 0.7;
    context.beginPath(); context.arc(centerX, centerY, radius, 0, core.TAU); context.stroke();
    context.restore();
  }

  function drawSkylight(context, x, y, w, h) {
    context.save();
    context.fillStyle = 'rgba(0, 5, 9, 0.38)';
    context.fillRect(x + 2, y + 3, w, h);
    context.fillStyle = '#26383e';
    context.fillRect(x - 1, y - 1, w + 2, h + 2);
    const glass = context.createLinearGradient(x, y, x + w, y + h);
    glass.addColorStop(0, '#a5c4c7');
    glass.addColorStop(0.28, '#476f7d');
    glass.addColorStop(0.55, '#183b4c');
    glass.addColorStop(1, '#0c2533');
    context.fillStyle = glass;
    context.fillRect(x, y, w, h);
    context.fillStyle = 'rgba(224, 244, 238, 0.24)';
    context.beginPath();
    context.moveTo(x + 2, y + 1);
    context.lineTo(x + w * 0.42, y + 1);
    context.lineTo(x + w * 0.7, y + h - 1);
    context.lineTo(x + w * 0.35, y + h - 1);
    context.closePath(); context.fill();
    context.strokeStyle = 'rgba(211, 228, 222, 0.5)';
    context.lineWidth = 0.7;
    context.strokeRect(x, y, w, h);
    context.restore();
  }

  function drawSolarPanel(context, x, y, w, h) {
    context.save();
    context.fillStyle = 'rgba(0, 5, 9, 0.35)';
    context.fillRect(x + 3, y + 4, w, h);
    const panel = context.createLinearGradient(x, y, x + w, y + h);
    panel.addColorStop(0, '#35566d');
    panel.addColorStop(0.45, '#102c44');
    panel.addColorStop(1, '#071a2c');
    context.fillStyle = panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = '#8a9da2';
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
    context.strokeStyle = 'rgba(145, 180, 198, 0.38)';
    context.lineWidth = 0.55;
    for (let col = 1; col < 4; col += 1) {
      context.beginPath(); context.moveTo(x + w * col / 4, y); context.lineTo(x + w * col / 4, y + h); context.stroke();
    }
    for (let row = 1; row < 3; row += 1) {
      context.beginPath(); context.moveTo(x, y + h * row / 3); context.lineTo(x + w, y + h * row / 3); context.stroke();
    }
    context.fillStyle = 'rgba(195, 225, 235, 0.12)';
    context.beginPath(); context.moveTo(x + 2, y + 2); context.lineTo(x + w * 0.55, y + 2); context.lineTo(x + w * 0.25, y + h - 2); context.lineTo(x + 2, y + h - 2); context.closePath(); context.fill();
    context.restore();
  }

  function drawTree(tree, context) {
    context.fillStyle = '#07131088';
    context.beginPath(); context.ellipse(tree.x + 5, tree.y + 6, tree.size * 1.05, tree.size * 0.72, 0, 0, core.TAU); context.fill();
    context.fillStyle = '#234f36';
    context.beginPath(); context.arc(tree.x, tree.y, tree.size, 0, core.TAU); context.fill();
    context.fillStyle = '#3f7349';
    context.beginPath(); context.arc(tree.x - tree.size * 0.25, tree.y - tree.size * 0.22, tree.size * 0.72, 0, core.TAU); context.fill();
    context.fillStyle = '#6a9158';
    context.beginPath(); context.arc(tree.x - tree.size * 0.35, tree.y - tree.size * 0.38, tree.size * 0.34, 0, core.TAU); context.fill();
  }

  function drawStreetLights(context) {
    city.lights.forEach((light) => {
      const gradient = context.createRadialGradient(light.x, light.y, 2, light.x, light.y, 76);
      gradient.addColorStop(0, '#ffe9a738');
      gradient.addColorStop(0.45, '#ffe9a712');
      gradient.addColorStop(1, '#ffe9a700');
      context.fillStyle = gradient;
      context.beginPath(); context.arc(light.x, light.y, 76, 0, core.TAU); context.fill();
      context.strokeStyle = '#1a2428';
      context.lineWidth = 3;
      context.beginPath(); context.moveTo(light.x + 3, light.y + 4); context.lineTo(light.x + 9, light.y + 12); context.stroke();
      context.fillStyle = '#fff1bd';
      context.shadowColor = '#ffe9a7';
      context.shadowBlur = 8;
      context.fillRect(light.x - 2, light.y - 2, 5, 5);
      context.shadowBlur = 0;
    });
  }

  function drawNeonBoards(context) {
    city.neonSigns.forEach((sign) => {
      context.save();
      context.translate(sign.x, sign.y);
      context.fillStyle = '#101820';
      context.strokeStyle = sign.color;
      context.lineWidth = 1.5;
      context.shadowColor = sign.color;
      context.shadowBlur = 9;
      roundedRect(context, -sign.width / 2, -8, sign.width, 16, 2);
      context.fill();
      context.stroke();
      context.fillStyle = sign.color;
      context.font = '700 9px Courier New';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(sign.text, 0, 1, sign.width - 8);
      context.restore();
    });
  }

  function drawNeonGlow() {
    city.neonSigns.forEach((sign) => {
      if (!visible(sign.x, sign.y, 100)) return;
      const point = screenPosition(sign.x, sign.y);
      const flicker = reducedMotion ? 0.9 : 0.8 + Math.sin(elapsed * 3 + sign.phase) * 0.12 + Math.sin(elapsed * 11 + sign.phase) * 0.05;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(point.x, point.y, 2, point.x, point.y, 64);
      glow.addColorStop(0, hexToRgba(sign.color, 0.2 * flicker));
      glow.addColorStop(0.45, hexToRgba(sign.color, 0.07 * flicker));
      glow.addColorStop(1, hexToRgba(sign.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(point.x, point.y, 64, 0, core.TAU); ctx.fill();
      const reflection = ctx.createLinearGradient(point.x, point.y + 8, point.x, point.y + 82);
      reflection.addColorStop(0, hexToRgba(sign.color, 0.13 * flicker));
      reflection.addColorStop(1, hexToRgba(sign.color, 0));
      ctx.fillStyle = reflection;
      ctx.fillRect(point.x - sign.width / 2, point.y + 8, sign.width, 74);
      ctx.restore();
    });
  }

  function drawDistrictLabels(context) {
    context.save();
    context.textAlign = 'center';
    mapData.districts.forEach((district, index) => {
      context.font = '900 18px Courier New';
      context.fillStyle = '#a7b89b28';
      context.fillText(district.name, district.x, district.y);
      context.font = '10px Courier New';
      context.fillStyle = '#c1d0bd35';
      context.fillText(`NORDHAUSEN // 0${index + 1}`, district.x, district.y + 18);
    });
    context.restore();
  }

  function hexToRgba(hex, alpha) {
    const value = Number.parseInt(hex.slice(1), 16);
    const red = (value >> 16) & 255;
    const green = (value >> 8) & 255;
    const blue = value & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  function shiftColor(hex, amount) {
    const value = Number.parseInt(hex.slice(1), 16);
    const red = core.clamp(((value >> 16) & 255) + amount, 0, 255);
    const green = core.clamp(((value >> 8) & 255) + amount, 0, 255);
    const blue = core.clamp((value & 255) + amount, 0, 255);
    return `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`;
  }

  function drawSkidMarks() {
    ctx.save();
    ctx.translate(screenPosition(0, 0).x, screenPosition(0, 0).y);
    skidMarks.forEach((mark) => {
      ctx.save();
      ctx.translate(mark.x, mark.y);
      ctx.rotate(mark.angle);
      ctx.fillStyle = `rgba(5, 10, 12, ${Math.min(0.42, mark.life * 0.1)})`;
      ctx.fillRect(-10, -10, 18, 3);
      ctx.fillRect(-10, 7, 18, 3);
      ctx.restore();
    });
    ctx.restore();
  }

  function drawHeadlights(vehicle, player = false) {
    if (!visible(vehicle.x, vehicle.y, 190)) return;
    const point = screenPosition(vehicle.x, vehicle.y);
    const length = player ? 185 : 120;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(vehicle.angle);
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(24, 0, length, 0);
    beam.addColorStop(0, player ? '#fff2b538' : '#fff2b524');
    beam.addColorStop(0.45, player ? '#fff2b512' : '#fff2b50b');
    beam.addColorStop(1, '#fff2b500');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(24, -8);
    ctx.lineTo(length, -44);
    ctx.lineTo(length, 44);
    ctx.lineTo(24, 8);
    ctx.closePath();
    ctx.fill();
    if (vehicle.police) {
      const color = Math.sin(vehicle.flash) > 0 ? '#ff4d5e' : '#5d8dff';
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
      glow.addColorStop(0, hexToRgba(color, 0.28));
      glow.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 52, 0, core.TAU); ctx.fill();
    }
    ctx.restore();
  }

  function vehicleBodyPath(context) {
    context.beginPath();
    context.moveTo(-25, -6);
    context.quadraticCurveTo(-24, -10, -19, -11);
    context.lineTo(15, -11);
    context.quadraticCurveTo(23, -10, 26, -5);
    context.lineTo(26, 5);
    context.quadraticCurveTo(23, 10, 15, 11);
    context.lineTo(-19, 11);
    context.quadraticCurveTo(-24, 10, -25, 6);
    context.closePath();
  }

  function vehicleSpriteKey(vehicle, player) {
    return `${vehicle.color}/${player ? 'player' : 'traffic'}/${vehicle.police ? 'police' : 'civil'}`;
  }

  function createVehicleSprite(vehicle, player, key) {
    const sprite = document.createElement('canvas');
    sprite.width = VEHICLE_SPRITE_BOUNDS.w * VEHICLE_SPRITE_SCALE;
    sprite.height = VEHICLE_SPRITE_BOUNDS.h * VEHICLE_SPRITE_SCALE;
    const context = sprite.getContext('2d');
    context.scale(VEHICLE_SPRITE_SCALE, VEHICLE_SPRITE_SCALE);
    context.translate(-VEHICLE_SPRITE_BOUNDS.x, -VEHICLE_SPRITE_BOUNDS.y);
    const seed = Array.from(key).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 1997);
    const rng = core.seededRandom(seed);
    context.save();
    context.translate(2.5, 3.5);
    context.shadowColor = 'rgba(0, 4, 8, 0.72)';
    context.shadowBlur = 5;
    vehicleBodyPath(context);
    context.fillStyle = '#02070b';
    context.fill();
    context.restore();
    [-15, 14].forEach((wheelX) => {
      [-1, 1].forEach((side) => {
        const wheelY = side * 11.2;
        const rubber = context.createLinearGradient(0, wheelY - 3, 0, wheelY + 3);
        rubber.addColorStop(0, '#303638');
        rubber.addColorStop(0.35, '#090d0f');
        rubber.addColorStop(1, '#020405');
        context.fillStyle = rubber;
        roundedRect(context, wheelX - 6, wheelY - 3, 12, 6, 2);
        context.fill();
        context.strokeStyle = '#020405';
        context.lineWidth = 0.7;
        context.stroke();
        const rim = context.createLinearGradient(wheelX - 3, wheelY - 2, wheelX + 3, wheelY + 2);
        rim.addColorStop(0, '#e0e5df');
        rim.addColorStop(0.35, '#77858a');
        rim.addColorStop(0.7, '#c3cdca');
        rim.addColorStop(1, '#3d4b52');
        context.fillStyle = rim;
        roundedRect(context, wheelX - 3.2, wheelY - 2.1, 6.4, 4.2, 1.2);
        context.fill();
        context.strokeStyle = '#26343a';
        context.lineWidth = 0.55;
        context.beginPath();
        context.moveTo(wheelX - 2.5, wheelY); context.lineTo(wheelX + 2.5, wheelY);
        context.moveTo(wheelX, wheelY - 1.7); context.lineTo(wheelX, wheelY + 1.7);
        context.stroke();
      });
    });
    const body = context.createLinearGradient(0, -11, 0, 11);
    body.addColorStop(0, shiftColor(vehicle.color, 58));
    body.addColorStop(0.18, shiftColor(vehicle.color, 28));
    body.addColorStop(0.46, vehicle.color);
    body.addColorStop(0.78, shiftColor(vehicle.color, -24));
    body.addColorStop(1, shiftColor(vehicle.color, -52));
    vehicleBodyPath(context);
    context.fillStyle = body;
    context.fill();
    context.save();
    vehicleBodyPath(context);
    context.clip();
    const clearcoat = context.createRadialGradient(-7, -8, 1, -7, -8, 37);
    clearcoat.addColorStop(0, 'rgba(255, 255, 244, 0.34)');
    clearcoat.addColorStop(0.38, 'rgba(255, 255, 244, 0.08)');
    clearcoat.addColorStop(1, 'rgba(255, 255, 244, 0)');
    context.fillStyle = clearcoat;
    context.fillRect(-27, -12, 54, 24);
    const lengthShade = context.createLinearGradient(-26, 0, 26, 0);
    lengthShade.addColorStop(0, 'rgba(0, 7, 12, 0.24)');
    lengthShade.addColorStop(0.25, 'rgba(0, 7, 12, 0)');
    lengthShade.addColorStop(0.72, 'rgba(255, 255, 255, 0.04)');
    lengthShade.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
    context.fillStyle = lengthShade;
    context.fillRect(-27, -12, 54, 24);
    for (let i = 0; i < 280; i += 1) {
      context.fillStyle = rng() > 0.5 ? 'rgba(255, 255, 255, 0.075)' : 'rgba(0, 8, 12, 0.065)';
      context.fillRect(-25 + rng() * 51, -11 + rng() * 22, 0.25 + rng() * 0.65, 0.2 + rng() * 0.45);
    }
    if (vehicle.police) {
      context.fillStyle = '#e6ece9';
      context.fillRect(-12, -12, 21, 24);
      context.fillStyle = '#15252d';
      context.fillRect(-26, -12, 13, 24);
      context.fillRect(15, -12, 12, 24);
      context.fillStyle = '#2c74a0';
      context.fillRect(-11, -11, 2, 22);
      context.fillRect(7, -11, 2, 22);
    } else if (player) {
      context.fillStyle = 'rgba(245, 248, 231, 0.82)';
      context.fillRect(-25, -2.6, 51, 1.25);
      context.fillRect(-25, 1.35, 51, 1.25);
      context.fillStyle = 'rgba(20, 28, 25, 0.32)';
      context.fillRect(-25, -1.1, 51, 0.55);
      context.fillRect(-25, 2.85, 51, 0.55);
    }
    context.strokeStyle = 'rgba(2, 10, 14, 0.32)';
    context.lineWidth = 0.55;
    [-13, 7, 18].forEach((panelX) => {
      context.beginPath(); context.moveTo(panelX, -10.5); context.lineTo(panelX, 10.5); context.stroke();
    });
    context.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    context.beginPath(); context.moveTo(16, -8); context.quadraticCurveTo(20, 0, 16, 8); context.stroke();
    context.beginPath(); context.moveTo(-20, -7); context.quadraticCurveTo(-17, 0, -20, 7); context.stroke();
    context.restore();
    vehicleBodyPath(context);
    context.strokeStyle = 'rgba(2, 8, 12, 0.82)';
    context.lineWidth = 0.9;
    context.stroke();
    const bumper = context.createLinearGradient(0, -10, 0, 10);
    bumper.addColorStop(0, '#7d898b');
    bumper.addColorStop(0.45, '#26343a');
    bumper.addColorStop(1, '#10191e');
    context.fillStyle = bumper;
    roundedRect(context, 23.5, -9, 3.5, 18, 1.5); context.fill();
    roundedRect(context, -27, -9, 3.5, 18, 1.5); context.fill();
    const sideGlass = context.createLinearGradient(0, -10, 0, 10);
    sideGlass.addColorStop(0, '#7ea4aa');
    sideGlass.addColorStop(0.35, '#183b49');
    sideGlass.addColorStop(1, '#071823');
    context.fillStyle = sideGlass;
    roundedRect(context, -8, -10, 16, 3, 1); context.fill();
    roundedRect(context, -8, 7, 16, 3, 1); context.fill();
    const rearGlass = context.createLinearGradient(-16, 0, -7, 0);
    rearGlass.addColorStop(0, '#102c3a');
    rearGlass.addColorStop(0.5, '#7299a0');
    rearGlass.addColorStop(1, '#173642');
    context.fillStyle = rearGlass;
    context.beginPath();
    context.moveTo(-16, -7.5); context.lineTo(-8, -9); context.lineTo(-8, 9); context.lineTo(-16, 7.5);
    context.quadraticCurveTo(-18, 0, -16, -7.5); context.closePath(); context.fill();
    context.fillStyle = 'rgba(5, 12, 16, 0.58)';
    roundedRect(context, -13.5, -5.5, 4, 4, 1); context.fill();
    roundedRect(context, -13.5, 1.5, 4, 4, 1); context.fill();
    const windshield = context.createLinearGradient(7, -8, 17, 8);
    windshield.addColorStop(0, '#a1c2c2');
    windshield.addColorStop(0.28, '#365f6c');
    windshield.addColorStop(0.62, '#102c3b');
    windshield.addColorStop(1, '#071a27');
    context.fillStyle = windshield;
    context.beginPath();
    context.moveTo(7, -9); context.lineTo(15, -7); context.quadraticCurveTo(18, 0, 15, 7);
    context.lineTo(7, 9); context.closePath(); context.fill();
    context.fillStyle = 'rgba(225, 244, 238, 0.2)';
    context.beginPath(); context.moveTo(9, -7); context.lineTo(12, -6); context.lineTo(16, 5); context.lineTo(13, 6); context.closePath(); context.fill();
    context.fillStyle = 'rgba(4, 11, 15, 0.5)';
    roundedRect(context, 9, -5.5, 4, 4, 1); context.fill();
    roundedRect(context, 9, 1.5, 4, 4, 1); context.fill();
    const roof = context.createLinearGradient(0, -9, 0, 9);
    if (vehicle.police) {
      roof.addColorStop(0, '#ffffff');
      roof.addColorStop(0.45, '#dfe7e4');
      roof.addColorStop(1, '#8e9b9c');
    } else {
      roof.addColorStop(0, shiftColor(vehicle.color, 48));
      roof.addColorStop(0.42, shiftColor(vehicle.color, 12));
      roof.addColorStop(1, shiftColor(vehicle.color, -34));
    }
    context.fillStyle = roof;
    roundedRect(context, -8, -9, 15, 18, 3); context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    context.lineWidth = 0.65;
    context.stroke();
    const roofSheen = context.createRadialGradient(-3, -5, 0.5, -3, -5, 12);
    roofSheen.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    roofSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = roofSheen;
    roundedRect(context, -8, -9, 15, 18, 3); context.fill();
    if (player && !vehicle.police) {
      context.fillStyle = 'rgba(245, 248, 231, 0.88)';
      context.fillRect(-7, -2.6, 13, 1.25);
      context.fillRect(-7, 1.35, 13, 1.25);
      context.fillStyle = 'rgba(18, 27, 25, 0.78)';
      roundedRect(context, -4, -3.4, 8, 6.8, 1.2); context.fill();
      context.fillStyle = '#f2f5e9';
      context.font = '700 5.5px Arial';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('07', 0, 0.3);
    }
    context.strokeStyle = 'rgba(3, 11, 15, 0.5)';
    context.lineWidth = 0.55;
    context.beginPath();
    context.moveTo(-7, -10); context.lineTo(-7, -8);
    context.moveTo(7, -10); context.lineTo(7, -8);
    context.moveTo(-7, 8); context.lineTo(-7, 10);
    context.moveTo(7, 8); context.lineTo(7, 10);
    context.stroke();
    context.fillStyle = '#c4ceca';
    roundedRect(context, -3, -11, 4, 1, 0.5); context.fill();
    roundedRect(context, -3, 10, 4, 1, 0.5); context.fill();
    context.fillStyle = shiftColor(vehicle.color, -35);
    roundedRect(context, 4, -15, 5, 3, 1); context.fill();
    roundedRect(context, 4, 12, 5, 3, 1); context.fill();
    context.fillStyle = '#111f26';
    roundedRect(context, 5, -14.5, 3, 1.5, 0.7); context.fill();
    roundedRect(context, 5, 13, 3, 1.5, 0.7); context.fill();
    context.strokeStyle = 'rgba(2, 9, 13, 0.55)';
    context.lineWidth = 0.6;
    context.beginPath(); context.arc(-18, 8.5, 1.6, 0, core.TAU); context.stroke();
    context.fillStyle = '#101a1f';
    roundedRect(context, 24, -3, 2.5, 6, 0.8); context.fill();
    context.strokeStyle = '#738187';
    context.lineWidth = 0.45;
    for (let grilleY = -2; grilleY <= 2; grilleY += 1) {
      context.beginPath(); context.moveTo(24.2, grilleY); context.lineTo(26.2, grilleY); context.stroke();
    }
    [-1, 1].forEach((side) => {
      const lampY = side * 7;
      const headlight = context.createLinearGradient(21, lampY, 26, lampY);
      headlight.addColorStop(0, '#7e9ba4');
      headlight.addColorStop(0.45, '#e9f5ed');
      headlight.addColorStop(1, '#fff7cf');
      context.fillStyle = headlight;
      roundedRect(context, 21, lampY - 2.5, 5, 5, 1.2); context.fill();
      context.strokeStyle = '#d7e5df';
      context.lineWidth = 0.45;
      context.beginPath(); context.moveTo(22, lampY); context.lineTo(25.5, lampY); context.stroke();
      const taillight = context.createLinearGradient(-26, lampY, -21, lampY);
      taillight.addColorStop(0, '#7d1518');
      taillight.addColorStop(0.5, '#e33b32');
      taillight.addColorStop(1, '#5d1418');
      context.fillStyle = taillight;
      roundedRect(context, -26, lampY - 2.5, 5, 5, 1.2); context.fill();
    });
    context.fillStyle = '#d8ddd4';
    context.fillRect(-27.2, -2, 1.8, 4);
    context.fillRect(25.5, -2, 1.8, 4);
    if (vehicle.police) {
      context.fillStyle = '#0b1218';
      roundedRect(context, -3, -12, 6, 24, 2); context.fill();
      context.fillStyle = 'rgba(255, 55, 70, 0.48)';
      roundedRect(context, -2, -10, 4, 8, 1); context.fill();
      context.fillStyle = 'rgba(70, 125, 255, 0.48)';
      roundedRect(context, -2, 2, 4, 8, 1); context.fill();
      context.fillStyle = '#10191e';
      context.beginPath(); context.arc(8, -11.5, 1.8, 0, core.TAU); context.fill();
    }
    return sprite;
  }

  function getVehicleSprite(vehicle, player) {
    const key = vehicleSpriteKey(vehicle, player);
    if (!vehicleSprites.has(key)) {
      vehicleSprites.set(key, createVehicleSprite(vehicle, player, key));
    }
    return vehicleSprites.get(key);
  }

  function drawVehicle(vehicle, player = false) {
    if (!visible(vehicle.x, vehicle.y, 70)) return;
    const point = screenPosition(vehicle.x, vehicle.y);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(vehicle.angle);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      getVehicleSprite(vehicle, player),
      VEHICLE_SPRITE_BOUNDS.x,
      VEHICLE_SPRITE_BOUNDS.y,
      VEHICLE_SPRITE_BOUNDS.w,
      VEHICLE_SPRITE_BOUNDS.h
    );
    const braking = player && inCar && (controls.down || controls.handbrake);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    [-1, 1].forEach((side) => {
      const lampY = side * 7;
      const headlightGlow = ctx.createRadialGradient(24, lampY, 0, 24, lampY, 8);
      headlightGlow.addColorStop(0, 'rgba(255, 250, 214, 0.52)');
      headlightGlow.addColorStop(1, 'rgba(255, 250, 214, 0)');
      ctx.fillStyle = headlightGlow;
      ctx.beginPath(); ctx.arc(24, lampY, 8, 0, core.TAU); ctx.fill();
    });
    ctx.shadowColor = '#ff3028';
    ctx.shadowBlur = braking ? 15 : 5;
    ctx.fillStyle = braking ? 'rgba(255, 190, 165, 0.95)' : 'rgba(255, 55, 42, 0.34)';
    roundedRect(ctx, -26, -9.5, 4, 5, 1); ctx.fill();
    roundedRect(ctx, -26, 4.5, 4, 5, 1); ctx.fill();
    ctx.shadowBlur = 0;
    if (player && inCar && (controls.left || controls.right) && Math.sin(elapsed * 12) > 0) {
      ctx.shadowColor = '#ffb14a';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ffd27a';
      const indicatorY = controls.left ? -10 : 8;
      roundedRect(ctx, 20, indicatorY, 4, 2, 0.7); ctx.fill();
      roundedRect(ctx, -24, indicatorY, 4, 2, 0.7); ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (vehicle.police) {
      const redFirst = Math.sin(vehicle.flash) > 0;
      ctx.shadowBlur = 14;
      ctx.shadowColor = redFirst ? '#ff4d5e' : '#5d8dff';
      ctx.fillStyle = redFirst ? '#ff8b96' : '#596d77';
      roundedRect(ctx, -2, -10, 4, 8, 1); ctx.fill();
      ctx.shadowColor = redFirst ? '#5d8dff' : '#ff4d5e';
      ctx.fillStyle = redFirst ? '#596d77' : '#8eb2ff';
      roundedRect(ctx, -2, 2, 4, 8, 1); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
    ctx.restore();
  }

  function drawPedestrians() {
    pedestrians.forEach((person) => {
      if (person.active) drawPerson(person, false);
    });
  }

  function drawPerson(person, isPlayer) {
    if (!visible(person.x, person.y, 30)) return;
    const point = screenPosition(person.x, person.y);
    const walking = isPlayer ? person.moving : true;
    const stride = walking ? Math.sin(person.phase) * 2.1 : 0;
    const bob = walking ? Math.abs(Math.sin(person.phase)) * 0.65 : 0;
    const skin = person.skin || '#e7c39e';
    const hair = person.hair || '#2b211d';
    const pants = person.pants || '#26343a';
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.fillStyle = 'rgba(5, 10, 13, 0.48)';
    ctx.beginPath(); ctx.ellipse(1.5, 4, 7, 3.2, 0, 0, core.TAU); ctx.fill();
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(223, 244, 91, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, core.TAU); ctx.stroke();
    }
    ctx.translate(0, bob);
    ctx.rotate(person.angle || 0);
    ctx.lineCap = 'round';
    const feet = [-8 + stride, -8 - stride];
    [-1, 1].forEach((side, index) => {
      ctx.strokeStyle = '#10181d';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-4, side * 2.4); ctx.lineTo(feet[index], side * 2.8); ctx.stroke();
      ctx.strokeStyle = pants;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-4, side * 2.4); ctx.lineTo(feet[index], side * 2.8); ctx.stroke();
      ctx.strokeStyle = '#0b1116';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(feet[index] - 1, side * 2.8); ctx.lineTo(feet[index] + 2, side * 2.8); ctx.stroke();
    });
    [-1, 1].forEach((side) => {
      const handX = 0.5 - stride * side * 0.65;
      const handY = side * 6.3;
      ctx.strokeStyle = shiftColor(person.color, -28);
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(-1, side * 3.8); ctx.lineTo(handX, handY); ctx.stroke();
      ctx.fillStyle = skin;
      ctx.beginPath(); ctx.arc(handX, handY, 1.45, 0, core.TAU); ctx.fill();
    });
    if (person.accessory === 'bag') {
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-3, -3.5); ctx.lineTo(1, 5); ctx.stroke();
      ctx.fillStyle = '#8a6542';
      roundedRect(ctx, -4.5, 4, 5, 4, 1); ctx.fill();
      ctx.strokeStyle = '#b08a5a';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const shirt = ctx.createLinearGradient(0, -5, 0, 5);
    shirt.addColorStop(0, shiftColor(person.color, 30));
    shirt.addColorStop(0.48, person.color);
    shirt.addColorStop(1, shiftColor(person.color, -34));
    ctx.fillStyle = '#101a20';
    roundedRect(ctx, -5.8, -5, 10.8, 10, 2.5); ctx.fill();
    ctx.fillStyle = shirt;
    roundedRect(ctx, -5, -4.4, 9.5, 8.8, 2.2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.65;
    ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(2.5, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(5, 12, 16, 0.35)';
    ctx.beginPath(); ctx.moveTo(-1, -4); ctx.lineTo(-1, 4); ctx.stroke();
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.arc(4, 0, 3.7, 0, core.TAU); ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(5, 0, 2.65, 0, core.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(7.1, 0, 1.05, 0, core.TAU); ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.arc(3.25, 0, 2.25, Math.PI / 2, Math.PI * 1.5); ctx.fill();
    if (person.accessory === 'hat') {
      ctx.fillStyle = shiftColor(person.color, -45);
      ctx.beginPath(); ctx.arc(4, 0, 3.75, 0, core.TAU); ctx.fill();
      roundedRect(ctx, 5, -3.4, 3, 6.8, 1.2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(3, -2.8, 1, 5.6);
    }
    ctx.restore();
  }

  function drawMissionMarker() {
    if (state === 'menu' || state === 'won' || state === 'gameover') return;
    const target = currentTarget();
    const point = screenPosition(target.x, target.y);
    const onScreen = point.x > 45 && point.x < view.w - 45 && point.y > 65 && point.y < view.h - 65;
    const pulse = 1 + Math.sin(elapsed * 5) * 0.12;
    if (onScreen) {
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.strokeStyle = '#ff6445';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -elapsed * 20;
      ctx.beginPath(); ctx.arc(0, 0, 31 * pulse, 0, core.TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff644522';
      ctx.beginPath(); ctx.arc(0, 0, 25 * pulse, 0, core.TAU); ctx.fill();
      ctx.fillStyle = '#ff6445';
      ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(11, 8); ctx.lineTo(0, 4); ctx.lineTo(-11, 8); ctx.closePath(); ctx.fill();
      ctx.font = '700 10px Courier New';
      ctx.textAlign = 'center';
      const label = `${missionPhase === 'pickup' ? 'A' : 'B'} // ${target.label}`;
      const width = ctx.measureText(label).width + 18;
      ctx.fillStyle = '#0b131de8';
      ctx.fillRect(-width / 2, -58, width, 22);
      ctx.strokeStyle = '#ff6445';
      ctx.strokeRect(-width / 2, -58, width, 22);
      ctx.fillStyle = '#ffb08d';
      ctx.fillText(label, 0, -44);
      ctx.restore();
    } else {
      const center = { x: view.w / 2, y: view.h / 2 };
      const angle = Math.atan2(point.y - center.y, point.x - center.x);
      const marginX = Math.max(45, view.w * 0.08);
      const marginY = Math.max(75, view.h * 0.16);
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const scale = Math.min((view.w / 2 - marginX) / Math.max(0.0001, Math.abs(dx)), (view.h / 2 - marginY) / Math.max(0.0001, Math.abs(dy)));
      const indicator = { x: center.x + dx * scale, y: center.y + dy * scale };
      ctx.save();
      ctx.translate(indicator.x, indicator.y);
      ctx.rotate(angle);
      ctx.fillStyle = '#ff6445';
      ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(-9, -10); ctx.lineTo(-4, 0); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.font = '9px Courier New';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb08d';
      const actor = activeActor();
      ctx.fillText(`${Math.round(core.distance(actor.x, actor.y, target.x, target.y) / 10)} M`, indicator.x, indicator.y + 25);
    }
  }

  function drawParticles() {
    ctx.save();
    ctx.translate(screenPosition(0, 0).x, screenPosition(0, 0).y);
    particles.forEach((particle) => {
      ctx.fillStyle = particle.color;
      if (particle.kind === 'smoke') {
        ctx.globalAlpha = core.clamp(particle.life / particle.maxLife, 0, 1) * 0.24;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, core.TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = Math.max(0, particle.life * 1.8);
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
      }
    });
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawSpeedEffects() {
    if (reducedMotion || state !== 'playing' || !inCar || Math.abs(car.speed) < 220) return;
    const alpha = core.clamp((Math.abs(car.speed) - 220) / 180, 0, 1) * 0.12;
    ctx.save();
    ctx.strokeStyle = `rgba(210, 235, 255, ${alpha})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 14; i += 1) {
      const y = (i * 83 + weatherTime * 260) % view.h;
      const length = 25 + (i % 4) * 13;
      ctx.beginPath();
      if (i % 2 === 0) {
        ctx.moveTo(0, y); ctx.lineTo(length, y - 8);
      } else {
        ctx.moveTo(view.w, y); ctx.lineTo(view.w - length, y - 8);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWeather() {
    if (!rainDrops.length) return;
    ctx.save();
    ctx.lineWidth = 1;
    rainDrops.forEach((drop) => {
      ctx.strokeStyle = `rgba(155, 200, 225, ${drop.alpha})`;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.drift * 0.035, drop.y - drop.length);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawVignette() {
    const gradient = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.25, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.72);
    gradient.addColorStop(0, '#00000000');
    gradient.addColorStop(1, '#020710a6');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, view.w, view.h);
    if (wanted > 0 && state === 'playing') {
      ctx.strokeStyle = `rgba(255, 70, 70, ${0.12 + Math.sin(elapsed * 6) * 0.05})`;
      ctx.lineWidth = 12;
      ctx.strokeRect(0, 0, view.w, view.h);
    }
  }

  function render() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.save();
    if (feedback.trauma > 0 && !reducedMotion) {
      const offset = core.shakeOffset(feedback.trauma, weatherTime, 22);
      ctx.translate(offset.x, offset.y);
    }
    drawWorld();
    drawNeonGlow();
    drawSkidMarks();
    traffic.forEach((vehicle) => drawHeadlights(vehicle));
    police.forEach((officer) => drawHeadlights(officer));
    if (inCar) drawHeadlights(car, true);
    drawMissionMarker();
    drawPedestrians();
    traffic.forEach((vehicle) => drawVehicle(vehicle));
    police.forEach((officer) => drawVehicle(officer));
    drawVehicle(car, true);
    if (!inCar) drawPerson(player, true);
    drawParticles();
    ctx.restore();
    drawSpeedEffects();
    drawWeather();
    drawVignette();
    drawMinimap();
  }

  function buildMinimapLayer() {
    const w = minimap.width;
    const h = minimap.height;
    const scale = Math.min((w - 24) / WORLD.width, (h - 24) / WORLD.height);
    const ox = (w - WORLD.width * scale) / 2;
    const oy = (h - WORLD.height * scale) / 2;
    minimapLayer = document.createElement('canvas');
    minimapLayer.width = w;
    minimapLayer.height = h;
    const context = minimapLayer.getContext('2d');
    context.fillStyle = '#0b171d';
    context.fillRect(0, 0, w, h);
    context.fillStyle = '#1d3029';
    context.fillRect(ox, oy, WORLD.width * scale, WORLD.height * scale);
    context.save();
    context.translate(ox, oy);
    context.scale(scale, scale);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    city.water.forEach((area) => {
      tracePolygon(context, area.points);
      context.fillStyle = '#24505c';
      context.fill();
    });
    context.fillStyle = '#53615d';
    city.buildings.forEach((building) => {
      tracePolygon(context, building.points);
      context.fill();
    });
    context.strokeStyle = '#3c4b4d';
    ROADS.segments.forEach((road) => {
      traceLine(context, road.points);
      context.lineWidth = Math.max(8 * MAP_ZOOM, road.width);
      context.stroke();
    });
    context.restore();
    context.strokeStyle = '#54666a';
    context.lineWidth = 2;
    context.strokeRect(1, 1, w - 2, h - 2);
  }

  function drawMinimap() {
    const w = minimap.width;
    const h = minimap.height;
    const scale = Math.min((w - 24) / WORLD.width, (h - 24) / WORLD.height);
    const ox = (w - WORLD.width * scale) / 2;
    const oy = (h - WORLD.height * scale) / 2;
    const mapX = (x) => ox + x * scale;
    const mapY = (y) => oy + y * scale;
    if (!minimapLayer) buildMinimapLayer();
    mctx.clearRect(0, 0, w, h);
    mctx.drawImage(minimapLayer, 0, 0);
    if (state !== 'menu' && state !== 'won' && state !== 'gameover') {
      const target = currentTarget();
      mctx.strokeStyle = '#ff6445';
      mctx.lineWidth = 3;
      mctx.beginPath(); mctx.arc(mapX(target.x), mapY(target.y), 9 + Math.sin(elapsed * 5) * 2, 0, core.TAU); mctx.stroke();
      mctx.fillStyle = '#ff6445';
      mctx.beginPath(); mctx.arc(mapX(target.x), mapY(target.y), 4, 0, core.TAU); mctx.fill();
    }
    police.forEach((officer) => {
      mctx.fillStyle = '#6ba8ff';
      mctx.beginPath(); mctx.arc(mapX(officer.x), mapY(officer.y), 4, 0, core.TAU); mctx.fill();
    });
    if (!inCar) {
      mctx.fillStyle = '#dff45b';
      mctx.fillRect(mapX(car.x) - 4, mapY(car.y) - 4, 8, 8);
    }
    const actor = activeActor();
    mctx.save();
    mctx.translate(mapX(actor.x), mapY(actor.y));
    mctx.rotate(actor.angle);
    if (!inCar) mctx.scale(0.75, 0.75);
    mctx.fillStyle = inCar ? '#dff45b' : '#f4f7ee';
    mctx.beginPath(); mctx.moveTo(11, 0); mctx.lineTo(-7, -6); mctx.lineTo(-4, 0); mctx.lineTo(-7, 6); mctx.closePath(); mctx.fill();
    mctx.restore();
    mctx.strokeStyle = '#54666a';
    mctx.lineWidth = 2;
    mctx.strokeRect(1, 1, w - 2, h - 2);
  }

  function updateHUD() {
    const mission = currentMission();
    const target = currentTarget();
    const actor = activeActor();
    const targetDistance = core.distance(actor.x, actor.y, target.x, target.y);
    const speed = Math.round(Math.abs(car.speed) * 0.55);
    ui.speedValue.textContent = inCar ? String(speed).padStart(3, '0') : '---';
    ui.speedUnit.textContent = inCar ? 'KM/H' : 'MODUS';
    ui.gearValue.textContent = inCar ? (car.speed < -3 ? 'R' : (Math.abs(car.speed) < 3 ? 'N' : 'D')) : 'F';
    ui.healthLabel.textContent = inCar ? 'FAHRZEUG' : 'GESUNDHEIT';
    ui.healthValue.textContent = `${Math.ceil(health)}%`;
    ui.healthBar.style.width = `${health}%`;
    ui.healthBar.style.background = health < 30 ? '#ff6445' : '#dff45b';
    ui.scoreValue.textContent = formatScore(score);
    ui.cashValue.textContent = `$ ${Math.round(cash).toLocaleString('de-DE')}`;
    ui.distanceValue.textContent = `${(distanceDriven / 1000).toFixed(1)} KM`;
    ui.jobsValue.textContent = `${jobsCompleted} / ${MISSIONS.length}`;
    ui.bestTimeValue.textContent = bestTime ? core.formatTime(bestTime) : '—';
    ui.missionNumber.textContent = `JOB ${String(missionIndex + 1).padStart(2, '0')}—${String(MISSIONS.length).padStart(2, '0')}`;
    ui.missionKicker.textContent = mission.kicker;
    ui.missionTitle.textContent = mission.title;
    ui.missionDescription.textContent = mission.description;
    ui.missionIcon.textContent = mission.icon;
    ui.routeFrom.textContent = mission.pickup.label;
    ui.routeTo.textContent = mission.dropoff.label;
    ui.routeFromState.textContent = missionPhase === 'pickup' ? 'AKTIV' : 'ERLEDIGT';
    ui.routeToState.textContent = missionPhase === 'dropoff' ? 'AKTIV' : 'GESPERRT';
    ui.missionReward.textContent = `$ ${mission.reward.toLocaleString('de-DE')}`;
    ui.missionTimer.textContent = core.formatTime(missionTime);
    ui.missionTimer.classList.toggle('urgent', missionTime < 20 && state === 'playing');
    const progress = missionPhase === 'pickup' ? 12 + (1 - core.clamp(targetDistance / 1500, 0, 1)) * 30 : 58 + (1 - core.clamp(targetDistance / 1500, 0, 1)) * 35;
    ui.missionProgress.style.width = `${progress}%`;
    ui.districtName.textContent = getDistrict();
    ui.clockValue.textContent = getClock();
    ui.mapCoordinate.textContent = `X ${String(Math.round(actor.x)).padStart(4, '0')} / Y ${String(Math.round(actor.y)).padStart(4, '0')}`;
    [...ui.wantedStars.children].forEach((star, index) => star.classList.toggle('active', index < wanted));
    ui.wantedStars.setAttribute('aria-label', `Fahndungslevel ${wanted}`);
    const nearTarget = targetDistance < MISSION_INTERACTION_RANGE && state === 'playing';
    const nearCar = !inCar && core.distance(player.x, player.y, car.x, car.y) <= VEHICLE_INTERACTION_RANGE;
    const canExit = inCar && Math.abs(car.speed) <= EXIT_SPEED_LIMIT;
    ui.interactionPrompt.hidden = !nearTarget && !(state === 'playing' && (nearCar || canExit));
    if (nearTarget) ui.interactionText.textContent = missionPhase === 'pickup' ? 'PAKET AUFNEHMEN' : 'ZIEL ERREICHT / JOB ABSCHLIESSEN';
    else if (nearCar) ui.interactionText.textContent = 'EINSTEIGEN';
    else if (canExit && state === 'playing') ui.interactionText.textContent = 'AUSSTEIGEN';
    if (state === 'menu') ui.missionHint.textContent = 'BEREIT FÜR DEINE ERSTE FAHRT';
    else if (state === 'paused') ui.missionHint.textContent = 'PAUSE // DIE STADT WARTET';
    else if (state === 'won') ui.missionHint.textContent = 'ALLE JOBS ABGESCHLOSSEN';
    else if (state === 'gameover') ui.missionHint.textContent = inCar ? 'FAHRZEUG AUSSER BETRIEB' : 'SPIELER AUSSER BETRIEB';
    else if (nearTarget) ui.missionHint.textContent = `E DRÜCKEN // ${missionPhase === 'pickup' ? 'AUFNEHMEN' : 'ABLIEFERN'}`;
    else if (nearCar) ui.missionHint.textContent = 'E DRÜCKEN // EINSTEIGEN';
    else if (canExit) ui.missionHint.textContent = 'E DRÜCKEN // AUSSTEIGEN';
    else ui.missionHint.textContent = `${missionPhase === 'pickup' ? 'ABHOLUNG' : 'ZIEL'} // ${target.label} // ${Math.round(targetDistance / 10)} M`;
    const status = state === 'playing' ? (inCar ? (car.onRoad ? 'AUF DER STRASSE' : 'OFFROAD') : 'ZU FUSS') : state.toUpperCase();
    ui.statusText.innerHTML = `<i></i> ${status}`;
    const tips = [
      'Halte zum Aussteigen an und drücke E. Mit WASD gehst du zu Fuß, am Auto steigst du wieder ein.',
      'Halte die Handbremse im Drift gedrückt. Auf Gras verlierst du Geschwindigkeit.',
      'Die gelbe Markierung zeigt immer zum aktuellen Job. Die Minimap zeigt den kürzesten Überblick.',
      'Bei Fahndung verschwinden die Streifen nach einigen ruhigen Sekunden wieder.'
    ];
    ui.tipText.textContent = tips[missionIndex % tips.length];
  }

  function getDistrict() {
    const actor = activeActor();
    let nearest = mapData.districts[0];
    let nearestDistance = Infinity;
    mapData.districts.forEach((district) => {
      const distance = core.distance(actor.x, actor.y, district.x, district.y);
      if (distance < nearestDistance) {
        nearest = district;
        nearestDistance = distance;
      }
    });
    return nearest.name;
  }

  function getClock() {
    const total = (22 * 60 + 47 + Math.floor(elapsed / 2)) % (24 * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function initAudio() {
    if (!soundEnabled) return;
    if (audio) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = 48;
      gain.gain.value = 0;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      audio = { ctx: context, oscillator, gain };
    } catch (error) {
      audio = null;
    }
  }

  function updateAudio() {
    if (!audio) return;
    const active = soundEnabled && state === 'playing' && inCar;
    const volume = active ? 0.012 + Math.min(0.025, Math.abs(car.speed) / 10000) : 0;
    audio.gain.gain.setTargetAtTime(volume, audio.ctx.currentTime, 0.08);
    audio.oscillator.frequency.setTargetAtTime(42 + Math.abs(car.speed) * 0.32, audio.ctx.currentTime, 0.05);
  }

  function playBlip(frequency, duration) {
    if (!soundEnabled) return;
    initAudio();
    if (!audio) return;
    const oscillator = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.045, audio.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.ctx.destination);
    oscillator.start();
    oscillator.stop(audio.ctx.currentTime + duration);
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    ui.soundLabel.textContent = soundEnabled ? 'SOUND AN' : 'SOUND AUS';
    ui.soundButton.setAttribute('aria-pressed', String(soundEnabled));
    if (soundEnabled) {
      initAudio();
      playBlip(520, 0.08);
    }
    updateAudio();
  }

  const keyMap = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'handbrake'
  };

  document.addEventListener('keydown', (event) => {
    if (keyMap[event.code]) {
      controls[keyMap[event.code]] = true;
      event.preventDefault();
    }
    if (event.code === 'KeyE' && !event.repeat) {
      event.preventDefault();
      handleAction();
    }
    if ((event.code === 'KeyP' || event.code === 'Escape') && !event.repeat) {
      event.preventDefault();
      togglePause();
    }
    if (event.code === 'KeyM' && !event.repeat) toggleSound();
    if (event.code === 'Enter' && !event.repeat && state !== 'playing' && state !== 'paused') startGame();
  });
  document.addEventListener('keyup', (event) => {
    if (keyMap[event.code]) {
      controls[keyMap[event.code]] = false;
      event.preventDefault();
    }
  });
  window.addEventListener('blur', clearControls);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });

  document.querySelectorAll('[data-control]').forEach((button) => {
    const control = button.dataset.control;
    const press = (event) => {
      event.preventDefault();
      controls[control] = true;
      button.classList.add('pressed');
      if (button.setPointerCapture && event.pointerId !== undefined) button.setPointerCapture(event.pointerId);
    };
    const release = (event) => {
      event.preventDefault();
      controls[control] = false;
      button.classList.remove('pressed');
    };
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  });
  document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handleAction();
  }));

  ui.startButton.addEventListener('click', startGame);
  ui.resumeButton.addEventListener('click', togglePause);
  ui.restartButton.addEventListener('click', startGame);
  ui.pauseRestartButton.addEventListener('click', startGame);
  ui.pauseButton.addEventListener('click', togglePause);
  ui.soundButton.addEventListener('click', toggleSound);
  window.addEventListener('resize', resizeCanvas);

  function frame(now) {
    const dt = Math.min(0.034, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    feedback.update(now / 1000);
    if (state === 'playing') update(dt * feedback.timeScale);
    else {
      updateCamera(dt);
      updateParticles(dt);
      updateAudio();
    }
    updateWeather(dt);
    hudTimer += dt;
    if (hudTimer > 0.08) {
      updateHUD();
      hudTimer = 0;
    }
    render();
    requestAnimationFrame(frame);
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  city = buildCity();
  buildCityLayer();
  traffic = createTraffic();
  pedestrians = createPedestrians();
  resizeCanvas();
  updateHUD();
  requestAnimationFrame(frame);
})();
