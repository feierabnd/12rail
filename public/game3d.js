(() => {
  'use strict';

  const core = window.CityHeatCore;
  const canvas = document.getElementById('gameCanvas');
  if (!core || !canvas) return;

  const minimap = document.getElementById('minimap');
  const mctx = minimap.getContext('2d');
  const ui = {};
  [
    'districtName', 'wantedStars', 'clockValue', 'speedValue', 'gearValue', 'missionHint',
    'healthValue', 'healthBar', 'interactionPrompt', 'interactionText', 'toast', 'startScreen',
    'pauseScreen', 'endScreen', 'startButton', 'resumeButton', 'restartButton', 'pauseRestartButton',
    'pauseButton', 'soundButton', 'soundLabel', 'statusText', 'missionNumber', 'missionKicker',
    'missionTitle', 'missionDescription', 'missionIcon', 'routeFrom', 'routeTo', 'routeFromState',
    'routeToState', 'missionProgress', 'missionReward', 'missionTimer', 'scoreValue', 'cashValue',
    'distanceValue', 'jobsValue', 'bestTimeValue', 'mapCoordinate', 'tipText', 'endEyebrow',
    'endTitle', 'endDescription', 'endScore', 'gameFrame'
  ].forEach((id) => { ui[id] = document.getElementById(id); });

  const WORLD = { width: 2400, height: 1800 };
  const WORLD_SCALE = 0.08;
  const ROADS = { vertical: [180, 660, 1140, 1620, 2100], horizontal: [180, 620, 1060, 1500], width: 116, sidewalk: 25 };
  const MISSIONS = [
    {
      title: 'NACHTSCHICHT', kicker: 'LIEFERUNG / PRIORITÄT', icon: '↗', reward: 500, time: 100,
      description: 'Hol das Paket am Hafenlager und bring es sicher zum Neon Motel.',
      pickup: { x: 1140, y: 620, label: 'HAFENLAGER' },
      dropoff: { x: 2100, y: 1500, label: 'NEON MOTEL' }
    },
    {
      title: 'GOLDENE STUNDE', kicker: 'EXPRESS / KEIN DETOUR', icon: 'ϟ', reward: 750, time: 95,
      description: 'Ein Fahrgast wartet im Cloud Nine Tower. Bring ihn zur Union Station.',
      pickup: { x: 2100, y: 180, label: 'CLOUD NINE TOWER' },
      dropoff: { x: 180, y: 1060, label: 'UNION STATION' }
    },
    {
      title: 'LETZTE FAHRT', kicker: 'SONDERAUFTRAG / NACHT', icon: '★', reward: 1000, time: 90,
      description: 'Das letzte Paket liegt in Dock 09. City Hall wartet auf deine Ankunft.',
      pickup: { x: 180, y: 1500, label: 'DOCK 09' },
      dropoff: { x: 1620, y: 180, label: 'CITY HALL' }
    }
  ];
  const CAR_COLORS = ['#e76f51', '#69d9d0', '#e9c46a', '#8ecae6', '#b79ced', '#e8eddf', '#ef8354'];
  const BUILDING_COLORS = ['#34434b', '#3e4b50', '#414b55', '#2e3d47', '#4b4c4b', '#354b50'];
  const DAY_PHASES = [
    { h: 0, top: 0x07111f, bottom: 0x34465a, fog: 0x111c2a, hemiSky: 0x91a9c4, hemiGround: 0x182219, hemiI: 1.45, amb: 0x26364a, ambI: 0.42, sunI: 0, sunC: 0xffe6c0, exposure: 1.12, night: 1 },
    { h: 5.5, top: 0x07111f, bottom: 0x34465a, fog: 0x111c2a, hemiSky: 0x91a9c4, hemiGround: 0x182219, hemiI: 1.45, amb: 0x26364a, ambI: 0.42, sunI: 0, sunC: 0xffe6c0, exposure: 1.12, night: 1 },
    { h: 7, top: 0x33456b, bottom: 0xd98a4f, fog: 0x8a6a55, hemiSky: 0xc9a8a0, hemiGround: 0x2c2a26, hemiI: 1.5, amb: 0x4a4048, ambI: 0.5, sunI: 1.3, sunC: 0xffb070, exposure: 1.05, night: 0.55 },
    { h: 12, top: 0x3f6fa8, bottom: 0xa8c4d8, fog: 0x9db4c4, hemiSky: 0xbfd4e6, hemiGround: 0x3a4a38, hemiI: 1.7, amb: 0x607080, ambI: 0.55, sunI: 2.6, sunC: 0xfff2d8, exposure: 1.0, night: 0 },
    { h: 18.5, top: 0x2c3a66, bottom: 0xe08a5a, fog: 0x7a5a4e, hemiSky: 0xc0a498, hemiGround: 0x2c2a26, hemiI: 1.5, amb: 0x4a4048, ambI: 0.5, sunI: 1.1, sunC: 0xff9a55, exposure: 1.06, night: 0.45 },
    { h: 21, top: 0x0d1830, bottom: 0x4a5a74, fog: 0x1a2634, hemiSky: 0x8fa4c0, hemiGround: 0x182219, hemiI: 1.45, amb: 0x2c3c50, ambI: 0.44, sunI: 0, sunC: 0xffe6c0, exposure: 1.1, night: 0.9 },
    { h: 24, top: 0x07111f, bottom: 0x34465a, fog: 0x111c2a, hemiSky: 0x91a9c4, hemiGround: 0x182219, hemiI: 1.45, amb: 0x26364a, ambI: 0.42, sunI: 0, sunC: 0xffe6c0, exposure: 1.12, night: 1 }
  ];
  const dayNight = { ready: false, sky: null, fog: null, hemi: null, ambient: null, sun: null, moon: null, windowMaterial: null, bulbMaterial: null, poolMaterial: null };
  let tmpColorA = null;
  let tmpColorB = null;
  let crowdDensity = 1;
  const controls = Object.create(null);
  const view = { w: 1280, h: 720, dpr: 1 };
  const camera = { x: 660, y: 840 };
  let THREE;
  let renderer;
  let scene;
  let threeCamera;
  let worldGroup;
  let cityAssets;
  let vehicleAssets;
  let dummy;
  let forwardVector;
  let cameraDesired;
  let cameraTarget;
  let environmentTexture;
  let playerMesh;
  let missionMarker;
  let missionLabel;
  let missionLabelText = '';
  let rainPoints;
  let rainGeometry;
  let rainPositions;
  let particlePoints;
  let particleGeometry;
  let particlePositions;
  let particleColors;
  let skidMesh;
  let cityReady = false;
  const vehicleMeshes = new Map();
  const pedestrianMeshes = new Map();
  let city;
  let traffic = [];
  let pedestrians = [];
  let police = [];
  let particles = [];
  let skidMarks = [];
  let rainDrops = [];
  let weatherTime = 0;
  let shake = 0;
  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let car = makeCar();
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
    return { x: 660, y: 840, angle: -Math.PI / 2, speed: 0, color: '#dff45b', radius: 17, onRoad: true };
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
    const rng = core.seededRandom(1997);
    const buildings = [];
    const blocks = [];
    const parks = [];
    const trees = [];
    const lights = [];
    for (let i = 0; i < ROADS.vertical.length - 1; i += 1) {
      for (let j = 0; j < ROADS.horizontal.length - 1; j += 1) {
        const left = ROADS.vertical[i] + ROADS.width / 2 + ROADS.sidewalk;
        const right = ROADS.vertical[i + 1] - ROADS.width / 2 - ROADS.sidewalk;
        const top = ROADS.horizontal[j] + ROADS.width / 2 + ROADS.sidewalk;
        const bottom = ROADS.horizontal[j + 1] - ROADS.width / 2 - ROADS.sidewalk;
        const block = { x: left - 9, y: top - 9, w: right - left + 18, h: bottom - top + 18 };
        blocks.push(block);
        const gap = 13;
        const lotW = (right - left - gap) / 2;
        const lotH = (bottom - top - gap) / 2;
        for (let row = 0; row < 2; row += 1) {
          for (let col = 0; col < 2; col += 1) {
            const lot = { x: left + col * (lotW + gap), y: top + row * (lotH + gap), w: lotW, h: lotH };
            const roll = rng();
            if (roll < 0.16) {
              parks.push(lot);
              for (let t = 0; t < 4; t += 1) {
                trees.push({ x: lot.x + 15 + rng() * (lot.w - 30), y: lot.y + 15 + rng() * (lot.h - 30), size: 8 + rng() * 7 });
              }
              continue;
            }
            const insetX = 7 + rng() * 13;
            const insetY = 7 + rng() * 13;
            const w = Math.max(28, lot.w - insetX * 2);
            const h = Math.max(28, lot.h - insetY * 2);
            buildings.push({
              x: lot.x + insetX, y: lot.y + insetY, w, h,
              color: BUILDING_COLORS[Math.floor(rng() * BUILDING_COLORS.length)],
              roof: rng() > 0.5 ? '#53616a' : '#46545b',
              unit: rng() > 0.35,
              lit: rng() > 0.45
            });
            if (rng() > 0.55) trees.push({ x: lot.x + 5, y: lot.y + lot.h - 7, size: 6 + rng() * 4 });
          }
        }
      }
    }
    ROADS.vertical.forEach((x) => {
      ROADS.horizontal.forEach((y) => {
        lights.push({ x: x - ROADS.width / 2 - 13, y: y - ROADS.width / 2 - 13 });
        lights.push({ x: x + ROADS.width / 2 + 13, y: y + ROADS.width / 2 + 13 });
      });
    });
    for (let x = 70; x < WORLD.width; x += 115) {
      trees.push({ x, y: sixty(rng), size: 7 + rng() * 6 });
      trees.push({ x, y: WORLD.height - sixty(rng), size: 7 + rng() * 6 });
    }
    const detailRandom = core.seededRandom(4242);
    const neonSigns = [];
    const signTexts = ['HOTEL', '24/7', 'RAMEN', 'NEON', 'MOTEL', 'ARCADE', 'TAXI', 'CLUB'];
    const signColors = ['#69d9d0', '#ff5c8a', '#dff45b', '#8ecae6', '#ff6445'];
    buildings.forEach((building, index) => {
      building.variant = Math.floor(detailRandom() * 4);
      building.code = `B${String(index + 1).padStart(2, '0')}`;
      if (building.w > 72 && building.h > 55 && detailRandom() > 0.58) {
        const text = signTexts[Math.floor(detailRandom() * signTexts.length)];
        const sign = {
          x: building.x + building.w / 2,
          y: building.y + building.h - 12,
          text,
          color: signColors[Math.floor(detailRandom() * signColors.length)],
          phase: detailRandom() * core.TAU,
          width: text.length * 7 + 16
        };
        building.sign = sign;
        neonSigns.push(sign);
      }
    });
    parks.forEach((park) => { park.variant = Math.floor(detailRandom() * 3); });
    return { buildings, blocks, parks, trees, lights, neonSigns };
  }

  function sixty(rng) {
    return 30 + rng() * 60;
  }

  function createTraffic() {
    const rng = core.seededRandom(77);
    const vehicles = [];
    for (let i = 0; i < 16; i += 1) {
      const vertical = i % 2 === 0;
      const direction = rng() > 0.5 ? 1 : -1;
      const road = vertical ? ROADS.vertical[i % ROADS.vertical.length] : ROADS.horizontal[i % ROADS.horizontal.length];
      const position = 100 + rng() * (vertical ? WORLD.height - 200 : WORLD.width - 200);
      vehicles.push({
        x: vertical ? road + direction * 25 : position,
        y: vertical ? position : road + direction * 25,
        axis: vertical ? 'v' : 'h', road, direction,
        speed: 42 + rng() * 48,
        angle: vertical ? (direction > 0 ? Math.PI / 2 : -Math.PI / 2) : (direction > 0 ? 0 : Math.PI),
        color: CAR_COLORS[i % CAR_COLORS.length], radius: 15, police: false
      });
    }
    return vehicles;
  }

  function createPedestrians() {
    const rng = core.seededRandom(1997 + 11);
    const people = [];
    for (let i = 0; i < 28; i += 1) {
      const vertical = i % 3 === 0;
      const direction = rng() > 0.5 ? 1 : -1;
      const road = vertical ? ROADS.vertical[i % ROADS.vertical.length] : ROADS.horizontal[i % ROADS.horizontal.length];
      const side = rng() > 0.5 ? 1 : -1;
      const offset = ROADS.width / 2 + 14;
      const position = 80 + rng() * (vertical ? WORLD.height - 160 : WORLD.width - 160);
      people.push({
        x: vertical ? road + side * offset : position,
        y: vertical ? position : road + side * offset,
        axis: vertical ? 'v' : 'h', road, side, direction,
        band: i / 28,
        speed: 12 + rng() * 15, phase: rng() * core.TAU,
        color: ['#e8d7b5', '#e76f51', '#69d9d0', '#c4b5fd'][i % 4], active: true
      });
    }
    return people;
  }

  function resetGame() {
    random = core.seededRandom(1997);
    car = makeCar();
    camera.x = car.x;
    camera.y = car.y;
    traffic = createTraffic();
    pedestrians = createPedestrians();
    police = [];
    particles = [];
    skidMarks = [];
    shake = 0;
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
    if (cityReady) rebuildDynamicMeshes();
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
    showToast('SCHICHT BEGINNT // ERSTER JOB IST MARKIERT');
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
    clearControls();
    if (won) saveBestTime();
    ui.endEyebrow.textContent = won ? 'SCHICHT / ABGESCHLOSSEN' : 'FAHRZEUG / AUSSER BETRIEB';
    ui.endTitle.innerHTML = won ? 'STADT<br><em>GEHÖRT DIR.</em>' : 'GAME<br><em>OVER.</em>';
    ui.endDescription.textContent = won ? 'Drei Lieferungen. Ein legendärer Wagen.' : 'Die Stadt ist hart. Dein nächster Wagen wartet schon.';
    ui.endScore.textContent = formatScore(score);
    playJingle(won ? [523, 659, 784, 1047] : [330, 262, 196, 131], 0.16);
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
    const target = currentTarget();
    if (core.distance(car.x, car.y, target.x, target.y) > 88) {
      showToast('KEIN JOB IN REICHWEITE // FOLGE DER MARKIERUNG');
      return;
    }
    if (missionPhase === 'pickup') {
      missionPhase = 'dropoff';
      score += 150;
      playBlip(660, 0.12);
      showToast(`PAKET AN BOARD // NEUES ZIEL: ${currentMission().dropoff.label}`);
    } else {
      completeMission();
    }
    updateHUD();
  }

  function completeMission() {
    const finished = currentMission();
    const timeBonus = Math.round(missionTime * 5);
    cash += finished.reward;
    score += finished.reward + timeBonus;
    jobsCompleted += 1;
    playJingle([660, 880, 1320], 0.14);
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
    playJingle([220, 175, 140], 0.16);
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

  function damagePlayer(amount) {
    if (state !== 'playing') return;
    health = Math.max(0, health - amount);
    shake = Math.max(shake, 6);
    if (health <= 0) endGame(false);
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
    let hit = false;
    for (let pass = 0; pass < 2; pass += 1) {
      for (const building of city.buildings) {
        const resolution = core.resolveCircleRect(car.x, car.y, car.radius, building);
        if (resolution) {
          car.x = resolution.x;
          car.y = resolution.y;
          hit = true;
        }
      }
    }
    const boundedX = core.clamp(car.x, 25, WORLD.width - 25);
    const boundedY = core.clamp(car.y, 25, WORLD.height - 25);
    if (boundedX !== car.x || boundedY !== car.y) hit = true;
    car.x = boundedX;
    car.y = boundedY;
    if (hit) {
      if (Math.abs(car.speed) > 115) {
        damagePlayer(5);
        spawnParticles(car.x, car.y, '#ffcf70', 8);
        playNoise(0.32, 420, 0.16);
        registerIncident('CRASH', 1);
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
        playNoise(0.18, 500, 0.1);
        registerIncident('VORSICHT, FUSSGÄNGER', 1);
      }
    }
    for (const vehicle of traffic) {
      if (core.distance(car.x, car.y, vehicle.x, vehicle.y) < 31) {
        const angle = Math.atan2(car.y - vehicle.y, car.x - vehicle.x);
        car.x += Math.cos(angle) * 9;
        car.y += Math.sin(angle) * 9;
        car.speed *= -0.22;
        damagePlayer(7);
        spawnParticles(car.x, car.y, '#ff6445', 10);
        playNoise(0.45, 260, 0.2);
        registerIncident('VERKEHRSUNFALL', 1);
      }
    }
  }

  function updateTraffic(dt) {
    const factor = activityFactor(clockHour());
    for (const vehicle of traffic) {
      if (vehicle.axis === 'v') {
        vehicle.y += vehicle.direction * vehicle.speed * factor * dt;
        if (vehicle.y > WORLD.height - 55) vehicle.y = 55;
        if (vehicle.y < 55) vehicle.y = WORLD.height - 55;
        vehicle.x = vehicle.road + vehicle.direction * 25;
        vehicle.angle = vehicle.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        vehicle.x += vehicle.direction * vehicle.speed * factor * dt;
        if (vehicle.x > WORLD.width - 55) vehicle.x = 55;
        if (vehicle.x < 55) vehicle.x = WORLD.width - 55;
        vehicle.y = vehicle.road + vehicle.direction * 25;
        vehicle.angle = vehicle.direction > 0 ? 0 : Math.PI;
      }
    }
  }

  function updatePedestrians(dt) {
    const factor = activityFactor(clockHour());
    crowdDensity = core.clamp(factor, 0.3, 1);
    for (const person of pedestrians) {
      if (!person.active) {
        person.respawn -= dt;
        if (person.respawn <= 0) {
          person.active = true;
          person.x = person.axis === 'v' ? person.road + person.side * (ROADS.width / 2 + 14) : 60 + random() * (WORLD.width - 120);
          person.y = person.axis === 'v' ? 60 + random() * (WORLD.height - 120) : person.road + person.side * (ROADS.width / 2 + 14);
        }
        continue;
      }
      person.phase += dt * 5;
      if (person.axis === 'v') {
        person.y += person.direction * person.speed * factor * dt;
        if (person.y > WORLD.height - 45 || person.y < 45) person.direction *= -1;
      } else {
        person.x += person.direction * person.speed * factor * dt;
        if (person.x > WORLD.width - 45 || person.x < 45) person.direction *= -1;
      }
    }
  }

  function spawnPolice() {
    const points = [];
    ROADS.vertical.forEach((x) => ROADS.horizontal.forEach((y) => points.push({ x, y })));
    points.sort((a, b) => core.distance(b.x, b.y, car.x, car.y) - core.distance(a.x, a.y, car.x, car.y));
    const point = points[Math.floor(random() * Math.min(5, points.length))];
    police.push({ x: point.x, y: point.y, angle: 0, speed: 0, radius: 16, color: '#e8eddf', police: true, flash: 0, cooldown: 0 });
    playBlip(940, 0.1);
    playBlip(620, 0.1);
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
    for (const officer of police) {
      officer.flash += dt * 8;
      officer.cooldown = Math.max(0, officer.cooldown - dt);
      const targetAngle = Math.atan2(car.y - officer.y, car.x - officer.x);
      const turn = core.clamp(core.angleDifference(officer.angle, targetAngle), -2.5 * dt, 2.5 * dt);
      officer.angle += turn;
      officer.speed = Math.min(265, officer.speed + 170 * dt);
      officer.x += Math.cos(officer.angle) * officer.speed * dt;
      officer.y += Math.sin(officer.angle) * officer.speed * dt;
      officer.x = core.clamp(officer.x, 25, WORLD.width - 25);
      officer.y = core.clamp(officer.y, 25, WORLD.height - 25);
      for (const building of city.buildings) {
        const resolution = core.resolveCircleRect(officer.x, officer.y, officer.radius, building);
        if (resolution) {
          officer.x = resolution.x;
          officer.y = resolution.y;
          officer.speed *= 0.45;
        }
      }
      if (core.distance(officer.x, officer.y, car.x, car.y) < 35 && officer.cooldown <= 0) {
        officer.cooldown = 1.5;
        car.speed *= 0.45;
        damagePlayer(10);
        spawnParticles(car.x, car.y, '#6ba8ff', 9);
        playNoise(0.3, 300, 0.14);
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
    camera.x = core.lerp(camera.x, car.x + Math.cos(car.angle) * Math.min(100, Math.abs(car.speed) * 0.25), amount);
    camera.y = core.lerp(camera.y, car.y + Math.sin(car.angle) * Math.min(100, Math.abs(car.speed) * 0.25), amount);
    const halfW = view.w / 2;
    const halfH = view.h / 2;
    camera.x = view.w >= WORLD.width ? WORLD.width / 2 : core.clamp(camera.x, halfW, WORLD.width - halfW);
    camera.y = view.h >= WORLD.height ? WORLD.height / 2 : core.clamp(camera.y, halfH, WORLD.height - halfH);
  }

  function update(dt) {
    elapsed += dt;
    missionTime -= dt;
    if (missionTime <= 0) failMission();
    updateCar(dt);
    if (state !== 'playing') return;
    updateTraffic(dt);
    updatePedestrians(dt);
    updatePolice(dt);
    updateParticles(dt);
    updateCamera(dt);
    updateAudio();
  }

  async function initThree() {
    THREE = await import('./vendor/three.module.js');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101a29);
    scene.fog = new THREE.FogExp2(0x111c2a, 0.007);
    dayNight.fog = scene.fog;
    tmpColorA = new THREE.Color();
    tmpColorB = new THREE.Color();
    threeCamera = new THREE.PerspectiveCamera(58, view.w / view.h, 0.1, 500);
    threeCamera.position.set(car.x * WORLD_SCALE + 13, 7, car.y * WORLD_SCALE);
    threeCamera.lookAt(car.x * WORLD_SCALE, 1, car.y * WORLD_SCALE);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    dummy = new THREE.Object3D();
    forwardVector = new THREE.Vector3();
    cameraDesired = new THREE.Vector3();
    cameraTarget = new THREE.Vector3();
    initAssets();
    setupEnvironment();
    createSky();
    setupLighting();
    buildThreeCity();
    createMissionMarker();
    createParticleSystem();
    createSkidSystem();
    createRain();
    cityReady = true;
  }

  function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = new THREE.Scene();
    environment.background = new THREE.Color(0x1c2836);
    const room = new THREE.Mesh(
      new THREE.SphereGeometry(50, 16, 8),
      new THREE.MeshBasicMaterial({ color: 0x263646, side: THREE.BackSide })
    );
    environment.add(room);
    const coolPanel = new THREE.Mesh(new THREE.PlaneGeometry(22, 9), new THREE.MeshBasicMaterial({ color: 0xb9d5e8 }));
    coolPanel.position.set(-12, 16, -18);
    environment.add(coolPanel);
    const warmPanel = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), new THREE.MeshBasicMaterial({ color: 0xffd49a }));
    warmPanel.position.set(18, 8, 12);
    warmPanel.rotation.y = Math.PI / 2;
    environment.add(warmPanel);
    environmentTexture = pmrem.fromScene(environment, 0.08).texture;
    scene.environment = environmentTexture;
    scene.environmentIntensity = 0.65;
    pmrem.dispose();
  }

  function createSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new THREE.Color(0x07111f) },
          bottomColor: { value: new THREE.Color(0x34465a) }
        },
        vertexShader: 'varying vec3 vPosition; void main() { vPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vPosition; void main() { float h = normalize(vPosition).y * 0.5 + 0.5; gl_FragColor = vec4(mix(bottomColor, topColor, smoothstep(0.0, 1.0, h)), 1.0); }'
      })
    );
    scene.add(sky);
    dayNight.sky = sky.material;
  }

  function setupLighting() {
    const hemisphere = new THREE.HemisphereLight(0x91a9c4, 0x182219, 1.45);
    scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0x26364a, 0.42);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff2d8, 0);
    sun.position.set(-35, 65, 28);
    sun.target.position.set(WORLD.width * WORLD_SCALE / 2, 0, WORLD.height * WORLD_SCALE / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -85;
    sun.shadow.camera.right = 85;
    sun.shadow.camera.top = 85;
    sun.shadow.camera.bottom = -85;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 180;
    sun.shadow.bias = -0.00025;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);
    const moon = new THREE.DirectionalLight(0xb7c9ff, 2.1);
    moon.position.set(-35, 65, 28);
    moon.target.position.set(WORLD.width * WORLD_SCALE / 2, 0, WORLD.height * WORLD_SCALE / 2);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -85;
    moon.shadow.camera.right = 85;
    moon.shadow.camera.top = 85;
    moon.shadow.camera.bottom = -85;
    moon.shadow.camera.near = 0.5;
    moon.shadow.camera.far = 180;
    moon.shadow.bias = -0.00025;
    moon.shadow.camera.updateProjectionMatrix();
    scene.add(moon);
    scene.add(moon.target);
    dayNight.hemi = hemisphere;
    dayNight.ambient = ambient;
    dayNight.sun = sun;
    dayNight.moon = moon;
    dayNight.ready = true;
  }

  function makeDataTexture() {
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    const rng = core.seededRandom(333);
    for (let i = 0; i < size * size; i += 1) {
      const value = 42 + Math.floor(rng() * 28);
      data[i * 4] = value;
      data[i * 4 + 1] = value + 5;
      data[i * 4 + 2] = value + 10;
      data[i * 4 + 3] = 255;
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(12, 12);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  function makeRadialTexture() {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x - size / 2) / (size / 2);
        const dy = (y - size / 2) / (size / 2);
        const alpha = Math.max(0, 1 - Math.hypot(dx, dy));
        const index = (y * size + x) * 4;
        data[index] = 255;
        data[index + 1] = 255;
        data[index + 2] = 255;
        data[index + 3] = Math.round(alpha * alpha * 255);
      }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function makeTextSprite(text, color) {
    const label = document.createElement('canvas');
    label.width = 256;
    label.height = 64;
    const context = label.getContext('2d');
    context.clearRect(0, 0, 256, 64);
    context.fillStyle = '#07101a';
    context.fillRect(8, 12, 240, 40);
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.strokeRect(8, 12, 240, 40);
    context.font = '700 25px Courier New';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = color;
    context.shadowBlur = 12;
    context.fillStyle = color;
    context.fillText(text, 128, 33);
    const texture = new THREE.CanvasTexture(label);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const sprite = new THREE.Sprite(material);
    sprite.userData.texture = texture;
    return sprite;
  }

  function initAssets() {
    cityAssets = {
      box: new THREE.BoxGeometry(1, 1, 1),
      plane: new THREE.PlaneGeometry(1, 1),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 12),
      sphere: new THREE.SphereGeometry(1, 12, 8),
      crown: new THREE.IcosahedronGeometry(1, 1),
      asphalt: makeDataTexture(),
      radial: makeRadialTexture()
    };
    vehicleAssets = {
      body: new THREE.BoxGeometry(4.4, 0.55, 1.9),
      cabin: new THREE.BoxGeometry(2.1, 0.62, 1.65),
      roof: new THREE.BoxGeometry(1.75, 0.12, 1.5),
      wheel: new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12),
      hub: new THREE.CylinderGeometry(0.17, 0.17, 0.3, 12),
      light: new THREE.BoxGeometry(0.08, 0.18, 0.38),
      tireMaterial: new THREE.MeshStandardMaterial({ color: 0x090d12, roughness: 0.92 }),
      hubMaterial: new THREE.MeshStandardMaterial({ color: 0x8b969e, metalness: 0.85, roughness: 0.25 }),
      glassMaterial: new THREE.MeshStandardMaterial({ color: 0x284b5a, metalness: 0.55, roughness: 0.12, transparent: true, opacity: 0.88 }),
      headlightMaterial: new THREE.MeshStandardMaterial({ color: 0xfff1bd, emissive: 0xffe6a0, emissiveIntensity: 3 }),
      taillightMaterial: new THREE.MeshStandardMaterial({ color: 0xff4038, emissive: 0xff2018, emissiveIntensity: 2 })
    };
  }

  function addBox(parent, material, x, y, z, sx, sy, sz, cast = true) {
    const mesh = new THREE.Mesh(cityAssets.box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addPlane(parent, material, x, y, z, width, length) {
    const mesh = new THREE.Mesh(cityAssets.plane, material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(width, length, 1);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function makeInstances(geometry, material, transforms, parent = worldGroup) {
    if (!transforms.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    transforms.forEach((transform, index) => {
      dummy.position.set(transform.x || 0, transform.y || 0, transform.z || 0);
      dummy.rotation.set(transform.rx || 0, transform.ry || 0, transform.rz || 0);
      dummy.scale.set(transform.sx === undefined ? 1 : transform.sx, transform.sy === undefined ? 1 : transform.sy, transform.sz === undefined ? 1 : transform.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function buildThreeCity() {
    const centerX = WORLD.width * WORLD_SCALE / 2;
    const centerZ = WORLD.height * WORLD_SCALE / 2;
    const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x1d3328, roughness: 0.96 });
    addPlane(worldGroup, groundMaterial, centerX, -0.09, centerZ, WORLD.width * WORLD_SCALE, WORLD.height * WORLD_SCALE);
    const sidewalkMaterial = new THREE.MeshStandardMaterial({ color: 0x687373, roughness: 0.88 });
    city.blocks.forEach((block) => {
      addBox(worldGroup, sidewalkMaterial, (block.x + block.w / 2) * WORLD_SCALE, 0, (block.y + block.h / 2) * WORLD_SCALE, block.w * WORLD_SCALE, 0.18, block.h * WORLD_SCALE, false);
    });
    const parkMaterial = new THREE.MeshStandardMaterial({ color: 0x285540, roughness: 0.95 });
    const pathMaterial = new THREE.MeshStandardMaterial({ color: 0x8b8d70, roughness: 0.9 });
    city.parks.forEach((park) => {
      addBox(worldGroup, parkMaterial, (park.x + park.w / 2) * WORLD_SCALE, 0.02, (park.y + park.h / 2) * WORLD_SCALE, park.w * WORLD_SCALE, 0.12, park.h * WORLD_SCALE, false);
      addBox(worldGroup, pathMaterial, (park.x + park.w / 2) * WORLD_SCALE, 0.09, (park.y + park.h * 0.55) * WORLD_SCALE, park.w * WORLD_SCALE * 0.85, 0.035, 0.55, false);
    });
    const asphaltMaterial = new THREE.MeshStandardMaterial({ color: 0x6f7d8c, map: cityAssets.asphalt, roughness: 0.24, metalness: 0.28 });
    ROADS.vertical.forEach((x) => {
      addPlane(worldGroup, asphaltMaterial, x * WORLD_SCALE, 0.005, centerZ, ROADS.width * WORLD_SCALE, WORLD.height * WORLD_SCALE);
    });
    ROADS.horizontal.forEach((y) => {
      addPlane(worldGroup, asphaltMaterial, centerX, 0.006, y * WORLD_SCALE, WORLD.width * WORLD_SCALE, ROADS.width * WORLD_SCALE);
    });
    buildRoadMarkings();
    const windowTransforms = [];
    city.buildings.forEach((building, index) => {
      const width = building.w * WORLD_SCALE;
      const depth = building.h * WORLD_SCALE;
      const height = 8 + (index % 6) * 2.4 + building.variant * 1.4;
      const x = (building.x + building.w / 2) * WORLD_SCALE;
      const z = (building.y + building.h / 2) * WORLD_SCALE;
      const material = new THREE.MeshStandardMaterial({ color: building.color, roughness: 0.64, metalness: 0.18 });
      addBox(worldGroup, material, x, height / 2 + 0.1, z, width, height, depth);
      const roofMaterial = new THREE.MeshStandardMaterial({ color: building.roof, roughness: 0.72, metalness: 0.22 });
      addBox(worldGroup, roofMaterial, x, height + 0.18, z, width + 0.35, 0.28, depth + 0.35);
      if (index % 3 === 0) {
        const hvacMaterial = new THREE.MeshStandardMaterial({ color: 0x78858a, metalness: 0.65, roughness: 0.35 });
        addBox(worldGroup, hvacMaterial, x + width * 0.2, height + 0.65, z - depth * 0.15, Math.min(2, width * 0.25), 0.75, Math.min(1.4, depth * 0.2));
      }
      if (building.variant === 1) {
        const solarMaterial = new THREE.MeshStandardMaterial({ color: 0x183c50, metalness: 0.65, roughness: 0.2 });
        addBox(worldGroup, solarMaterial, x - width * 0.18, height + 0.38, z, width * 0.42, 0.08, depth * 0.42, false);
      }
      const floors = Math.min(4, Math.max(1, Math.floor(height / 3)));
      const columns = Math.min(3, Math.max(1, Math.floor(width / 3)));
      for (let floor = 0; floor < floors; floor += 1) {
        const y = 1.5 + floor * 2.35;
        for (let column = 0; column < columns; column += 1) {
          const wx = columns === 1 ? x : x - width / 2 + 1 + column * (width - 2) / (columns - 1);
          windowTransforms.push({ x: wx, y, z: z + depth / 2 + 0.035, sx: 0.65, sy: 0.72, sz: 0.07 });
          windowTransforms.push({ x: wx, y, z: z - depth / 2 - 0.035, sx: 0.65, sy: 0.72, sz: 0.07 });
        }
        const sideColumns = Math.min(2, Math.max(1, Math.floor(depth / 3)));
        for (let column = 0; column < sideColumns; column += 1) {
          const wz = sideColumns === 1 ? z : z - depth / 2 + 1 + column * (depth - 2) / (sideColumns - 1);
          windowTransforms.push({ x: x + width / 2 + 0.035, y, z: wz, sx: 0.07, sy: 0.72, sz: 0.65 });
          windowTransforms.push({ x: x - width / 2 - 0.035, y, z: wz, sx: 0.07, sy: 0.72, sz: 0.65 });
        }
      }
    });
    const windowMaterial = new THREE.MeshStandardMaterial({ color: 0x8fb7c0, emissive: 0x5b8f9b, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.35 });
    makeInstances(cityAssets.box, windowMaterial, windowTransforms);
    dayNight.windowMaterial = windowMaterial;
    city.neonSigns.forEach((sign, index) => {
      const sprite = makeTextSprite(sign.text, sign.color);
      sprite.position.set(sign.x * WORLD_SCALE, 5 + (index % 3) * 1.1, sign.y * WORLD_SCALE);
      sprite.scale.set(Math.max(3, sign.width * WORLD_SCALE * 1.5), 1.4, 1);
      worldGroup.add(sprite);
      const poolMaterial = new THREE.MeshBasicMaterial({ map: cityAssets.radial, color: sign.color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
      addPlane(worldGroup, poolMaterial, sign.x * WORLD_SCALE, 0.055, sign.y * WORLD_SCALE + 2, 8, 8);
    });
    buildStreetLights();
    buildTrees();
  }

  function buildRoadMarkings() {
    const yellow = [];
    const white = [];
    ROADS.vertical.forEach((x) => {
      for (let z = 0; z < WORLD.height; z += 50) {
        yellow.push({ x: x * WORLD_SCALE, y: 0.055, z: z * WORLD_SCALE, sx: 0.12, sy: 0.025, sz: 2.4 });
      }
    });
    ROADS.horizontal.forEach((y) => {
      for (let x = 0; x < WORLD.width; x += 50) {
        yellow.push({ x: x * WORLD_SCALE, y: 0.055, z: y * WORLD_SCALE, sx: 2.4, sy: 0.025, sz: 0.12 });
      }
    });
    const half = ROADS.width / 2;
    ROADS.vertical.forEach((x) => {
      ROADS.horizontal.forEach((y) => {
        for (let stripe = -2; stripe <= 2; stripe += 1) {
          white.push({ x: (x + stripe * 17) * WORLD_SCALE, y: 0.06, z: (y - half - 13) * WORLD_SCALE, sx: 0.8, sy: 0.025, sz: 1.1 });
          white.push({ x: (x + stripe * 17) * WORLD_SCALE, y: 0.06, z: (y + half + 13) * WORLD_SCALE, sx: 0.8, sy: 0.025, sz: 1.1 });
          white.push({ x: (x - half - 13) * WORLD_SCALE, y: 0.06, z: (y + stripe * 17) * WORLD_SCALE, sx: 1.1, sy: 0.025, sz: 0.8 });
          white.push({ x: (x + half + 13) * WORLD_SCALE, y: 0.06, z: (y + stripe * 17) * WORLD_SCALE, sx: 1.1, sy: 0.025, sz: 0.8 });
        }
      });
    });
    const yellowMaterial = new THREE.MeshStandardMaterial({ color: 0xd8c86c, emissive: 0x6b5c20, emissiveIntensity: 0.25, roughness: 0.5 });
    const whiteMaterial = new THREE.MeshStandardMaterial({ color: 0xd5ded8, roughness: 0.55 });
    makeInstances(cityAssets.box, yellowMaterial, yellow);
    makeInstances(cityAssets.box, whiteMaterial, white);
  }

  function buildStreetLights() {
    const poles = [];
    const bulbs = [];
    const pools = [];
    city.lights.forEach((light, index) => {
      if (index % 2) return;
      const x = light.x * WORLD_SCALE;
      const z = light.y * WORLD_SCALE;
      poles.push({ x, y: 1.8, z, sx: 0.07, sy: 3.6, sz: 0.07 });
      bulbs.push({ x, y: 3.65, z, sx: 0.17, sy: 0.17, sz: 0.17 });
      pools.push({ x, y: 0.05, z, sx: 7, sy: 7, sz: 1, rx: -Math.PI / 2 });
    });
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x29363d, metalness: 0.75, roughness: 0.35 });
    const bulbMaterial = new THREE.MeshStandardMaterial({ color: 0xfff1bd, emissive: 0xffe6a0, emissiveIntensity: 4 });
    const poolMaterial = new THREE.MeshBasicMaterial({ map: cityAssets.radial, color: 0xffe6a0, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false });
    makeInstances(cityAssets.cylinder, poleMaterial, poles);
    makeInstances(cityAssets.sphere, bulbMaterial, bulbs);
    makeInstances(cityAssets.plane, poolMaterial, pools);
    dayNight.bulbMaterial = bulbMaterial;
    dayNight.poolMaterial = poolMaterial;
  }

  function buildTrees() {
    const trunks = [];
    const crowns = [];
    city.trees.forEach((tree) => {
      const x = tree.x * WORLD_SCALE;
      const z = tree.y * WORLD_SCALE;
      const size = tree.size * WORLD_SCALE;
      trunks.push({ x, y: 1.1, z, sx: 0.12, sy: 2.2, sz: 0.12 });
      crowns.push({ x, y: 2.5 + size * 0.4, z, sx: size * 1.45, sy: size * 1.7, sz: size * 1.45 });
    });
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4b3525, roughness: 0.95 });
    const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x315f3d, roughness: 0.9, flatShading: true });
    makeInstances(cityAssets.cylinder, trunkMaterial, trunks);
    makeInstances(cityAssets.crown, crownMaterial, crowns);
  }

  function createMissionMarker() {
    missionMarker = new THREE.Group();
    const ringMaterial = new THREE.MeshStandardMaterial({ color: 0xff6445, emissive: 0xff3018, emissiveIntensity: 2.2, roughness: 0.3 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 8, 40), ringMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    missionMarker.add(ring);
    const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xff6445, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.5, 5, 12, 1, true), beamMaterial);
    beam.position.y = 2.5;
    missionMarker.add(beam);
    const light = new THREE.PointLight(0xff6445, 18, 12, 2);
    light.position.y = 2;
    missionMarker.add(light);
    missionMarker.visible = false;
    scene.add(missionMarker);
  }

  function createParticleSystem() {
    const maximum = 400;
    particlePositions = new Float32Array(maximum * 3);
    particleColors = new Float32Array(maximum * 3);
    particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });
    particlePoints = new THREE.Points(particleGeometry, material);
    particlePoints.frustumCulled = false;
    scene.add(particlePoints);
  }

  function createSkidSystem() {
    const material = new THREE.MeshBasicMaterial({ color: 0x05090b, transparent: true, opacity: 0.28, depthWrite: false });
    skidMesh = new THREE.InstancedMesh(cityAssets.plane, material, 180);
    skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    skidMesh.frustumCulled = false;
    skidMesh.count = 0;
    scene.add(skidMesh);
  }

  function createRain() {
    if (rainPoints) {
      scene.remove(rainPoints);
      rainGeometry.dispose();
      rainPoints.material.dispose();
    }
    const count = reducedMotion ? 0 : 420;
    const rng = core.seededRandom(2026);
    rainDrops = Array.from({ length: count }, () => ({
      x: (rng() - 0.5) * 70,
      y: rng() * 14,
      z: (rng() - 0.5) * 70,
      speed: 12 + rng() * 10
    }));
    rainPositions = new Float32Array(count * 3);
    rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({ color: 0xa7c7d9, size: 0.045, transparent: true, opacity: 0.38, depthWrite: false });
    rainPoints = new THREE.Points(rainGeometry, material);
    rainPoints.frustumCulled = false;
    rainPoints.visible = count > 0;
    scene.add(rainPoints);
    updateWeather(0);
  }

  function updateWeather(dt) {
    weatherTime += dt;
    shake = Math.max(0, shake - dt * 20);
    if (!rainPoints) return;
    const centerX = car.x * WORLD_SCALE;
    const centerZ = car.y * WORLD_SCALE;
    rainDrops.forEach((drop, index) => {
      drop.y -= drop.speed * dt;
      drop.x += 1.8 * dt;
      if (drop.y < 0) {
        drop.y = 10 + ((drop.x * 3 + drop.z * 5) % 8 + 8) % 8;
        drop.x = ((drop.x + 19) % 70 + 70) % 70 - 35;
        drop.z = ((drop.z + 31) % 70 + 70) % 70 - 35;
      }
      if (drop.x > 35) drop.x = -35;
      rainPositions[index * 3] = centerX + drop.x;
      rainPositions[index * 3 + 1] = drop.y;
      rainPositions[index * 3 + 2] = centerZ + drop.z;
    });
    rainGeometry.attributes.position.needsUpdate = true;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    view.w = Math.max(1, rect.width);
    view.h = Math.max(1, rect.height);
    view.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (renderer) {
      renderer.setPixelRatio(Math.min(view.dpr, 1.5));
      renderer.setSize(view.w, view.h, false);
      threeCamera.aspect = view.w / view.h;
      threeCamera.updateProjectionMatrix();
    }
    if (cityReady) createRain();
  }

  function rebuildDynamicMeshes() {
    vehicleMeshes.forEach((mesh) => worldGroup.remove(mesh));
    vehicleMeshes.clear();
    pedestrianMeshes.forEach((mesh) => worldGroup.remove(mesh));
    pedestrianMeshes.clear();
    if (playerMesh) worldGroup.remove(playerMesh);
    playerMesh = createCarMesh(car, true);
    worldGroup.add(playerMesh);
    syncDynamicMeshes(0);
  }

  function createCarMesh(vehicle, player = false) {
    const group = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: vehicle.color, metalness: 0.72, roughness: 0.24 });
    const body = new THREE.Mesh(vehicleAssets.body, paint);
    body.position.y = 0.65;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const cabin = new THREE.Mesh(vehicleAssets.cabin, vehicleAssets.glassMaterial);
    cabin.position.set(-0.25, 1.12, 0);
    cabin.castShadow = true;
    group.add(cabin);
    const roof = new THREE.Mesh(vehicleAssets.roof, paint);
    roof.position.set(-0.35, 1.48, 0);
    roof.castShadow = true;
    group.add(roof);
    addBox(group, paint, 1.45, 0.96, 0, 1.1, 0.08, 1.7);
    addBox(group, paint, -1.55, 0.96, 0, 0.85, 0.08, 1.7);
    addBox(group, paint, 0.25, 1.04, -1.04, 0.28, 0.14, 0.18);
    addBox(group, paint, 0.25, 1.04, 1.04, 0.28, 0.14, 0.18);
    const wheels = [];
    [[-1.35, -1], [-1.35, 1], [1.35, -1], [1.35, 1]].forEach(([x, z]) => {
      const wheel = new THREE.Mesh(vehicleAssets.wheel, vehicleAssets.tireMaterial);
      wheel.position.set(x, 0.42, z);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;
      group.add(wheel);
      const hub = new THREE.Mesh(vehicleAssets.hub, vehicleAssets.hubMaterial);
      hub.position.copy(wheel.position);
      hub.rotation.x = Math.PI / 2;
      group.add(hub);
      wheels.push(wheel);
    });
    const brakeMaterials = [];
    [-0.58, 0.58].forEach((z) => {
      const headlight = new THREE.Mesh(vehicleAssets.light, vehicleAssets.headlightMaterial);
      headlight.position.set(2.22, 0.72, z);
      group.add(headlight);
      const taillightMaterial = player ? vehicleAssets.taillightMaterial.clone() : vehicleAssets.taillightMaterial;
      const taillight = new THREE.Mesh(vehicleAssets.light, taillightMaterial);
      taillight.position.set(-2.22, 0.72, z);
      group.add(taillight);
      brakeMaterials.push(taillightMaterial);
    });
    if (player) {
      const stripeMaterial = new THREE.MeshStandardMaterial({ color: 0x1c2828, roughness: 0.5 });
      addBox(group, stripeMaterial, -0.1, 1.55, 0, 1.1, 0.035, 0.28, false);
      const spotlight = new THREE.SpotLight(0xffefc0, 95, 38, Math.PI / 7, 0.65, 1.4);
      spotlight.position.set(2.1, 0.8, 0);
      spotlight.target.position.set(16, 0.1, 0);
      group.add(spotlight);
      group.add(spotlight.target);
      group.userData.spotlight = spotlight;
    }
    if (vehicle.police) {
      const barMaterial = new THREE.MeshStandardMaterial({ color: 0x5d8dff, emissive: 0x5d8dff, emissiveIntensity: 4 });
      const bar = new THREE.Mesh(cityAssets.box, barMaterial);
      bar.position.set(-0.3, 1.65, 0);
      bar.scale.set(0.55, 0.12, 0.8);
      group.add(bar);
      const policeLight = new THREE.PointLight(0x5d8dff, 18, 10, 2);
      policeLight.position.set(-0.3, 1.8, 0);
      group.add(policeLight);
      group.userData.policeBar = bar;
      group.userData.policeLight = policeLight;
    }
    group.userData.wheels = wheels;
    group.userData.brakeMaterials = brakeMaterials;
    return group;
  }

  function createPedestrianMesh(person) {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: person.color, roughness: 0.85 });
    const body = new THREE.Mesh(cityAssets.cylinder, material);
    body.position.y = 0.85;
    body.scale.set(0.22, 0.75, 0.22);
    body.castShadow = true;
    group.add(body);
    const head = new THREE.Mesh(cityAssets.sphere, new THREE.MeshStandardMaterial({ color: 0xe7c39e, roughness: 0.8 }));
    head.position.y = 1.42;
    head.scale.set(0.18, 0.18, 0.18);
    head.castShadow = true;
    group.add(head);
    return group;
  }

  function syncVehicleMap(vehicles, dt) {
    const active = new Set(vehicles);
    vehicleMeshes.forEach((mesh, vehicle) => {
      if (!active.has(vehicle)) {
        worldGroup.remove(mesh);
        vehicleMeshes.delete(vehicle);
      }
    });
    vehicles.forEach((vehicle) => {
      let mesh = vehicleMeshes.get(vehicle);
      if (!mesh) {
        mesh = createCarMesh(vehicle, false);
        vehicleMeshes.set(vehicle, mesh);
        worldGroup.add(mesh);
      }
      syncVehicle(mesh, vehicle, dt, false);
    });
  }

  function syncDynamicMeshes(dt) {
    if (!playerMesh) return;
    syncVehicle(playerMesh, car, dt, true);
    syncVehicleMap(traffic.concat(police), dt);
    const activePeople = new Set(pedestrians);
    pedestrianMeshes.forEach((mesh, person) => {
      if (!activePeople.has(person)) {
        worldGroup.remove(mesh);
        pedestrianMeshes.delete(person);
      }
    });
    pedestrians.forEach((person) => {
      let mesh = pedestrianMeshes.get(person);
      if (!mesh) {
        mesh = createPedestrianMesh(person);
        pedestrianMeshes.set(person, mesh);
        worldGroup.add(mesh);
      }
      mesh.visible = person.active && person.band <= crowdDensity;
      mesh.position.set(person.x * WORLD_SCALE, 0.12 + Math.sin(person.phase) * 0.035, person.y * WORLD_SCALE);
      mesh.rotation.y = person.axis === 'v' ? 0 : Math.PI / 2;
    });
  }

  function syncVehicle(mesh, vehicle, dt, player) {
    mesh.position.set(vehicle.x * WORLD_SCALE, 0.02, vehicle.y * WORLD_SCALE);
    mesh.rotation.y = -vehicle.angle;
    mesh.userData.wheels.forEach((wheel) => { wheel.rotation.z -= vehicle.speed * WORLD_SCALE * dt / 0.36; });
    if (player) {
      const braking = controls.down || controls.handbrake;
      mesh.userData.brakeMaterials.forEach((material) => { material.emissiveIntensity = braking ? 5 : 2; });
    }
    if (vehicle.police) {
      const redFirst = Math.sin(vehicle.flash) > 0;
      const color = redFirst ? 0xff4d5e : 0x5d8dff;
      mesh.userData.policeBar.material.color.setHex(color);
      mesh.userData.policeBar.material.emissive.setHex(color);
      mesh.userData.policeLight.color.setHex(color);
      mesh.userData.policeLight.intensity = 14 + Math.sin(vehicle.flash * 2) * 5;
    }
  }

  function updateThreeCamera(dt) {
    const x = car.x * WORLD_SCALE;
    const z = car.y * WORLD_SCALE;
    forwardVector.set(Math.cos(car.angle), 0, Math.sin(car.angle));
    if (state === 'menu') {
      const angle = weatherTime * 0.12;
      cameraDesired.set(x + Math.sin(angle) * 13, 7, z + Math.cos(angle) * 13);
      cameraTarget.set(x, 1, z);
    } else {
      cameraDesired.set(x - forwardVector.x * 11, 5.4, z - forwardVector.z * 11);
      cameraTarget.set(x + forwardVector.x * 5, 1.1, z + forwardVector.z * 5);
    }
    if (shake > 0 && !reducedMotion) {
      cameraDesired.x += Math.sin(weatherTime * 91) * shake * 0.08;
      cameraDesired.y += Math.cos(weatherTime * 73) * shake * 0.05;
    }
    threeCamera.position.lerp(cameraDesired, 1 - Math.pow(0.001, Math.max(0.001, dt)));
    threeCamera.lookAt(cameraTarget);
  }

  function updateMissionMarker() {
    const visibleMarker = state === 'playing' || state === 'paused';
    missionMarker.visible = visibleMarker;
    if (!visibleMarker) return;
    const target = currentTarget();
    const text = `${missionPhase === 'pickup' ? 'A' : 'B'} // ${target.label}`;
    if (text !== missionLabelText) {
      if (missionLabel) {
        missionMarker.remove(missionLabel);
        missionLabel.userData.texture.dispose();
        missionLabel.material.dispose();
      }
      missionLabel = makeTextSprite(text, '#ff6445');
      missionLabel.position.set(0, 4.2, 0);
      missionLabel.scale.set(9, 2.1, 1);
      missionMarker.add(missionLabel);
      missionLabelText = text;
    }
    missionMarker.position.set(target.x * WORLD_SCALE, 0.04, target.y * WORLD_SCALE);
    missionMarker.rotation.y = elapsed * 0.55;
    const pulse = 1 + Math.sin(elapsed * 4) * 0.08;
    missionMarker.scale.set(pulse, 1, pulse);
  }

  function updateParticleSystem() {
    const count = Math.min(particles.length, 400);
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const particle = particles[i];
      particlePositions[i * 3] = particle.x * WORLD_SCALE;
      particlePositions[i * 3 + 1] = 0.25 + (particle.kind === 'smoke' ? particle.size * 0.08 : 0.1);
      particlePositions[i * 3 + 2] = particle.y * WORLD_SCALE;
      color.set(particle.color);
      particleColors[i * 3] = color.r;
      particleColors[i * 3 + 1] = color.g;
      particleColors[i * 3 + 2] = color.b;
    }
    particleGeometry.setDrawRange(0, count);
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.color.needsUpdate = true;
    particlePoints.visible = count > 0;
  }

  function updateSkidSystem() {
    const count = Math.min(skidMarks.length, 180);
    for (let i = 0; i < count; i += 1) {
      const mark = skidMarks[i];
      dummy.position.set(mark.x * WORLD_SCALE, 0.075, mark.y * WORLD_SCALE);
      dummy.rotation.set(-Math.PI / 2, 0, -mark.angle);
      dummy.scale.set(0.3, 1.6, 1);
      dummy.updateMatrix();
      skidMesh.setMatrixAt(i, dummy.matrix);
    }
    skidMesh.count = count;
    skidMesh.instanceMatrix.needsUpdate = true;
  }

  function render(dt) {
    if (!cityReady) return;
    syncDynamicMeshes(dt);
    updateThreeCamera(dt);
    updateMissionMarker();
    updateParticleSystem();
    updateSkidSystem();
    renderer.render(scene, threeCamera);
    drawMinimap();
  }



  function drawMinimap() {
    const w = minimap.width;
    const h = minimap.height;
    const scale = Math.min((w - 24) / WORLD.width, (h - 24) / WORLD.height);
    const ox = (w - WORLD.width * scale) / 2;
    const oy = (h - WORLD.height * scale) / 2;
    const mapX = (x) => ox + x * scale;
    const mapY = (y) => oy + y * scale;
    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = '#0b171d';
    mctx.fillRect(0, 0, w, h);
    mctx.fillStyle = '#1d3029';
    mctx.fillRect(ox, oy, WORLD.width * scale, WORLD.height * scale);
    mctx.fillStyle = '#3c4b4d';
    ROADS.vertical.forEach((x) => mctx.fillRect(mapX(x - ROADS.width / 2), oy, ROADS.width * scale, WORLD.height * scale));
    ROADS.horizontal.forEach((y) => mctx.fillRect(ox, mapY(y - ROADS.width / 2), WORLD.width * scale, ROADS.width * scale));
    mctx.fillStyle = '#53615d';
    city.buildings.forEach((building) => mctx.fillRect(mapX(building.x), mapY(building.y), Math.max(1, building.w * scale), Math.max(1, building.h * scale)));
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
    mctx.save();
    mctx.translate(mapX(car.x), mapY(car.y));
    mctx.rotate(car.angle);
    mctx.fillStyle = '#dff45b';
    mctx.beginPath(); mctx.moveTo(11, 0); mctx.lineTo(-7, -6); mctx.lineTo(-4, 0); mctx.lineTo(-7, 6); mctx.closePath(); mctx.fill();
    mctx.restore();
    mctx.strokeStyle = '#54666a';
    mctx.lineWidth = 2;
    mctx.strokeRect(1, 1, w - 2, h - 2);
  }

  function updateHUD() {
    const mission = currentMission();
    const target = currentTarget();
    const targetDistance = core.distance(car.x, car.y, target.x, target.y);
    const speed = Math.round(Math.abs(car.speed) * WORLD_SCALE * 3.6);
    ui.speedValue.textContent = String(speed).padStart(3, '0');
    ui.gearValue.textContent = car.speed < -3 ? 'R' : (Math.abs(car.speed) < 3 ? 'N' : 'D');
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
    ui.mapCoordinate.textContent = `X ${String(Math.round(car.x)).padStart(4, '0')} / Y ${String(Math.round(car.y)).padStart(4, '0')}`;
    [...ui.wantedStars.children].forEach((star, index) => star.classList.toggle('active', index < wanted));
    ui.wantedStars.setAttribute('aria-label', `Fahndungslevel ${wanted}`);
    const nearTarget = targetDistance < 88 && state === 'playing';
    ui.interactionPrompt.hidden = !nearTarget;
    ui.interactionText.textContent = missionPhase === 'pickup' ? 'PAKET AUFNEHMEN' : 'ZIEL ERREICHT / JOB ABSCHLIESSEN';
    if (state === 'menu') ui.missionHint.textContent = 'BEREIT FÜR DEINE ERSTE FAHRT';
    else if (state === 'paused') ui.missionHint.textContent = 'PAUSE // DIE STADT WARTET';
    else if (state === 'won') ui.missionHint.textContent = 'ALLE JOBS ABGESCHLOSSEN';
    else if (state === 'gameover') ui.missionHint.textContent = 'FAHRZEUG AUSSER BETRIEB';
    else if (nearTarget) ui.missionHint.textContent = `E DRÜCKEN // ${missionPhase === 'pickup' ? 'AUFNEHMEN' : 'ABLIEFERN'}`;
    else ui.missionHint.textContent = `${missionPhase === 'pickup' ? 'ABHOLUNG' : 'ZIEL'} // ${target.label} // ${Math.round(targetDistance / 10)} M`;
    ui.statusText.innerHTML = `<i></i> ${state === 'playing' ? (car.onRoad ? 'AUF DER STRASSE' : 'OFFROAD') : state.toUpperCase()}`;
    const tips = [
      'Halte die Handbremse im Drift gedrückt. Auf Gras verlierst du Geschwindigkeit.',
      'Die gelbe Markierung zeigt immer zum aktuellen Job. Die Minimap zeigt den kürzesten Überblick.',
      'Bei Fahndung verschwinden die Streifen nach einigen ruhigen Sekunden wieder.'
    ];
    ui.tipText.textContent = tips[missionIndex % tips.length];
  }

  function getDistrict() {
    if (car.y < 500 && car.x > 1500) return 'CLOUD NINE';
    if (car.y > 1250 && car.x < 800) return 'SOUTH DOCKS';
    if (car.x > 1500) return 'NEON DISTRICT';
    if (car.x < 800) return 'HARBOR';
    return 'DOWNTOWN';
  }

  function getClock() {
    const total = (22 * 60 + 47 + Math.floor(elapsed / 2)) % (24 * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function clockHour() {
    return (22 + 47 / 60 + elapsed / 120) % 24;
  }

  function activityFactor(hour) {
    const morning = Math.exp(-((hour - 8) ** 2) / 2.2);
    const evening = Math.exp(-((hour - 17.5) ** 2) / 2.6);
    const midday = Math.exp(-((hour - 13) ** 2) / 8);
    return core.clamp(0.45 + morning * 0.75 + evening * 0.75 + midday * 0.3, 0.35, 1.45);
  }

  function updateDayNight() {
    if (!dayNight.ready || !tmpColorA) return;
    const hour = clockHour();
    let a = DAY_PHASES[0];
    let b = DAY_PHASES[DAY_PHASES.length - 1];
    for (let i = 0; i < DAY_PHASES.length - 1; i += 1) {
      if (hour >= DAY_PHASES[i].h && hour <= DAY_PHASES[i + 1].h) {
        a = DAY_PHASES[i];
        b = DAY_PHASES[i + 1];
        break;
      }
    }
    const t = b.h === a.h ? 0 : (hour - a.h) / (b.h - a.h);
    const mix = (key) => a[key] + (b[key] - a[key]) * t;
    const mixColor = (key, target) => target.setHex(a[key]).lerp(tmpColorB.setHex(b[key]), t);
    dayNight.sky.uniforms.topColor.value.copy(mixColor('top', tmpColorA));
    dayNight.sky.uniforms.bottomColor.value.copy(mixColor('bottom', tmpColorA));
    dayNight.fog.color.copy(mixColor('fog', tmpColorA));
    if (scene.background && scene.background.isColor) scene.background.copy(dayNight.fog.color);
    dayNight.hemi.color.copy(mixColor('hemiSky', tmpColorA));
    dayNight.hemi.groundColor.copy(mixColor('hemiGround', tmpColorA));
    dayNight.hemi.intensity = mix('hemiI');
    dayNight.ambient.color.copy(mixColor('amb', tmpColorA));
    dayNight.ambient.intensity = mix('ambI');
    const night = mix('night');
    const travel = core.clamp((hour - 6) / 12, 0, 1);
    dayNight.sun.intensity = mix('sunI');
    dayNight.sun.color.copy(mixColor('sunC', tmpColorA));
    dayNight.sun.position.set(Math.cos(Math.PI * travel) * 60, Math.max(4, Math.sin(Math.PI * travel) * 70), 26);
    dayNight.sun.visible = dayNight.sun.intensity > 0.02;
    dayNight.moon.intensity = 0.35 + night * 1.75;
    renderer.toneMappingExposure = mix('exposure');
    if (dayNight.windowMaterial) dayNight.windowMaterial.emissiveIntensity = 0.12 + night * 0.6;
    if (dayNight.bulbMaterial) dayNight.bulbMaterial.emissiveIntensity = 0.2 + night * 3.8;
    if (dayNight.poolMaterial) dayNight.poolMaterial.opacity = 0.02 + night * 0.15;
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
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 600;
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 48;
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 24;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.45;
      osc1.connect(engineFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      osc1.start();
      osc2.start();
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const channel = noiseBuffer.getChannelData(0);
      for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
      const skidSource = ctx.createBufferSource();
      skidSource.buffer = noiseBuffer;
      skidSource.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 950;
      skidFilter.Q.value = 1.4;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();
      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 680;
      const sirenLfo = ctx.createOscillator();
      sirenLfo.type = 'sine';
      sirenLfo.frequency.value = 1.4;
      const sirenLfoGain = ctx.createGain();
      sirenLfoGain.gain.value = 190;
      sirenLfo.connect(sirenLfoGain);
      sirenLfoGain.connect(sirenOsc.frequency);
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenGain);
      sirenGain.connect(master);
      sirenOsc.start();
      sirenLfo.start();
      audio = { ctx, master, engineGain, engineFilter, osc1, osc2, skidGain, sirenGain, noiseBuffer };
    } catch (error) {
      audio = null;
    }
  }

  function updateAudio() {
    if (!audio) return;
    const now = audio.ctx.currentTime;
    const active = soundEnabled && state === 'playing';
    const speed = Math.abs(car.speed);
    const volume = active ? 0.012 + Math.min(0.025, speed / 10000) : 0;
    audio.engineGain.gain.setTargetAtTime(volume, now, 0.08);
    audio.osc1.frequency.setTargetAtTime(42 + speed * 0.32, now, 0.05);
    audio.osc2.frequency.setTargetAtTime(21 + speed * 0.16, now, 0.05);
    audio.engineFilter.frequency.setTargetAtTime(560 + speed * 4, now, 0.1);
    const skid = active && controls.handbrake && speed > 85 && car.onRoad ? 0.05 : 0;
    audio.skidGain.gain.setTargetAtTime(skid, now, 0.05);
    let siren = 0;
    if (active && police.length > 0) {
      let nearest = Infinity;
      police.forEach((officer) => {
        nearest = Math.min(nearest, core.distance(officer.x, officer.y, car.x, car.y));
      });
      siren = 0.05 - Math.min(0.035, nearest / 60000);
    }
    audio.sirenGain.gain.setTargetAtTime(siren, now, 0.12);
  }

  function playNoise(duration, cutoff, peak) {
    if (!soundEnabled) return;
    initAudio();
    if (!audio) return;
    const now = audio.ctx.currentTime;
    const source = audio.ctx.createBufferSource();
    source.buffer = audio.noiseBuffer;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 2, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, cutoff * 0.4), now + duration);
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    source.start(now);
    source.stop(now + duration);
  }

  function playJingle(frequencies, step) {
    if (!soundEnabled) return;
    initAudio();
    if (!audio) return;
    frequencies.forEach((frequency, index) => {
      const start = audio.ctx.currentTime + index * step;
      const oscillator = audio.ctx.createOscillator();
      const gain = audio.ctx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.05, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + step * 1.6);
      oscillator.connect(gain);
      gain.connect(audio.master);
      oscillator.start(start);
      oscillator.stop(start + step * 1.6);
    });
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
    gain.connect(audio.master);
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
  document.querySelectorAll('.mobile-controls button').forEach((button) => {
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });
  window.addEventListener('pointerdown', () => {
    if (soundEnabled) initAudio();
  }, { once: true });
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
    if (state === 'playing') update(dt);
    else {
      updateCamera(dt);
      updateParticles(dt);
      updateAudio();
    }
    updateWeather(dt);
    updateDayNight();
    hudTimer += dt;
    if (hudTimer > 0.08) {
      updateHUD();
      hudTimer = 0;
    }
    render(dt);
    requestAnimationFrame(frame);
  }

  function load2DFallback() {
    if (window.CityHeat2DFallback) return;
    window.CityHeat2DFallback = true;
    const fallbackCanvas = canvas.cloneNode(false);
    canvas.replaceWith(fallbackCanvas);
    const script = document.createElement('script');
    script.src = './game.js';
    script.defer = true;
    document.body.appendChild(script);
  }

  city = buildCity();
  traffic = createTraffic();
  pedestrians = createPedestrians();
  initThree().then(() => {
    resizeCanvas();
    rebuildDynamicMeshes();
    updateHUD();
    requestAnimationFrame(frame);
  }).catch(() => load2DFallback());
})();
