(() => {
  'use strict';

  const core = window.CityHeatCore;
  const canvas = document.getElementById('gameCanvas');
  if (!core || !canvas) return;

  const ctx = canvas.getContext('2d');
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
  const controls = Object.create(null);
  const view = { w: 1280, h: 720, dpr: 1 };
  const camera = { x: 660, y: 840 };
  let city;
  let cityLayer;
  let rainDrops = [];
  let weatherTime = 0;
  let shake = 0;
  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let traffic = [];
  let pedestrians = [];
  let police = [];
  let particles = [];
  let skidMarks = [];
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
        registerIncident('VERKEHRSUNFALL', 1);
      }
    }
  }

  function updateTraffic(dt) {
    for (const vehicle of traffic) {
      if (vehicle.axis === 'v') {
        vehicle.y += vehicle.direction * vehicle.speed * dt;
        if (vehicle.y > WORLD.height - 55) vehicle.y = 55;
        if (vehicle.y < 55) vehicle.y = WORLD.height - 55;
        vehicle.x = vehicle.road + vehicle.direction * 25;
        vehicle.angle = vehicle.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        vehicle.x += vehicle.direction * vehicle.speed * dt;
        if (vehicle.x > WORLD.width - 55) vehicle.x = 55;
        if (vehicle.x < 55) vehicle.x = WORLD.width - 55;
        vehicle.y = vehicle.road + vehicle.direction * 25;
        vehicle.angle = vehicle.direction > 0 ? 0 : Math.PI;
      }
    }
  }

  function updatePedestrians(dt) {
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
        person.y += person.direction * person.speed * dt;
        if (person.y > WORLD.height - 45 || person.y < 45) person.direction *= -1;
      } else {
        person.x += person.direction * person.speed * dt;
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

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    view.w = Math.max(1, rect.width);
    view.h = Math.max(1, rect.height);
    view.dpr = Math.min(2, window.devicePixelRatio || 1);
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
    shake = Math.max(0, shake - dt * 20);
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
    drawRoads(layer);
    city.buildings.forEach((building) => drawBuilding(building, layer));
    city.trees.forEach((tree) => drawTree(tree, layer));
    drawStreetLights(layer);
    drawNeonBoards(layer);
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
    context.fillRect(park.x, park.y, park.w, park.h);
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

  function drawRoads(context) {
    const half = ROADS.width / 2;
    const rng = core.seededRandom(911);
    ROADS.vertical.forEach((x) => {
      context.fillStyle = '#65706d';
      context.fillRect(x - half - 11, 0, ROADS.width + 22, WORLD.height);
      const gradient = context.createLinearGradient(x - half, 0, x + half, 0);
      gradient.addColorStop(0, '#1b2530');
      gradient.addColorStop(0.48, '#303b46');
      gradient.addColorStop(1, '#1b2530');
      context.fillStyle = gradient;
      context.fillRect(x - half, 0, ROADS.width, WORLD.height);
      context.fillStyle = '#89918a';
      context.fillRect(x - half, 0, 2, WORLD.height);
      context.fillRect(x + half - 2, 0, 2, WORLD.height);
    });
    ROADS.horizontal.forEach((y) => {
      context.fillStyle = '#65706d';
      context.fillRect(0, y - half - 11, WORLD.width, ROADS.width + 22);
      const gradient = context.createLinearGradient(0, y - half, 0, y + half);
      gradient.addColorStop(0, '#1b2530');
      gradient.addColorStop(0.48, '#303b46');
      gradient.addColorStop(1, '#1b2530');
      context.fillStyle = gradient;
      context.fillRect(0, y - half, WORLD.width, ROADS.width);
      context.fillStyle = '#89918a';
      context.fillRect(0, y - half, WORLD.width, 2);
      context.fillRect(0, y + half - 2, WORLD.width, 2);
    });
    for (let i = 0; i < 1700; i += 1) {
      const vertical = rng() > 0.5;
      const road = vertical ? ROADS.vertical[Math.floor(rng() * ROADS.vertical.length)] : ROADS.horizontal[Math.floor(rng() * ROADS.horizontal.length)];
      const x = vertical ? road + (rng() - 0.5) * (ROADS.width - 12) : rng() * WORLD.width;
      const y = vertical ? rng() * WORLD.height : road + (rng() - 0.5) * (ROADS.width - 12);
      context.fillStyle = rng() > 0.5 ? '#ffffff0b' : '#00000018';
      context.fillRect(x, y, 1 + rng() * 5, 1 + rng() * 2);
    }
    context.save();
    context.strokeStyle = '#d8c86c';
    context.lineWidth = 2;
    context.setLineDash([28, 22]);
    ROADS.vertical.forEach((x) => {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, WORLD.height); context.stroke();
    });
    ROADS.horizontal.forEach((y) => {
      context.beginPath(); context.moveTo(0, y); context.lineTo(WORLD.width, y); context.stroke();
    });
    context.setLineDash([]);
    context.strokeStyle = '#c4d0cd35';
    context.lineWidth = 2;
    ROADS.vertical.forEach((x) => {
      context.beginPath(); context.moveTo(x - half + 12, 0); context.lineTo(x - half + 12, WORLD.height); context.stroke();
      context.beginPath(); context.moveTo(x + half - 12, 0); context.lineTo(x + half - 12, WORLD.height); context.stroke();
    });
    ROADS.horizontal.forEach((y) => {
      context.beginPath(); context.moveTo(0, y - half + 12); context.lineTo(WORLD.width, y - half + 12); context.stroke();
      context.beginPath(); context.moveTo(0, y + half - 12); context.lineTo(WORLD.width, y + half - 12); context.stroke();
    });
    context.restore();
    ROADS.vertical.forEach((x) => {
      ROADS.horizontal.forEach((y) => {
        context.fillStyle = '#d5ded8';
        for (let stripe = -2; stripe <= 2; stripe += 1) {
          context.fillRect(x + stripe * 17 - 6, y - half - 20, 10, 14);
          context.fillRect(x + stripe * 17 - 6, y + half + 6, 10, 14);
          context.fillRect(x - half - 20, y + stripe * 17 - 6, 14, 10);
          context.fillRect(x + half + 6, y + stripe * 17 - 6, 14, 10);
        }
        context.fillStyle = '#111b22';
        context.beginPath(); context.arc(x + 29, y - 27, 8, 0, core.TAU); context.fill();
        context.strokeStyle = '#56636a';
        context.lineWidth = 2;
        context.stroke();
        context.beginPath(); context.arc(x + 29, y - 27, 4, 0, core.TAU); context.stroke();
        context.fillStyle = '#17232a';
        context.fillRect(x - half + 3, y + 31, 5, 14);
        context.fillRect(x + half - 8, y - 45, 5, 14);
      });
    });
    ROADS.vertical.forEach((x) => {
      for (let y = 330; y < WORLD.height; y += 440) drawRoadArrow(context, x + 28, y, Math.PI / 2);
    });
    ROADS.horizontal.forEach((y) => {
      for (let x = 350; x < WORLD.width; x += 520) drawRoadArrow(context, x, y + 28, 0);
    });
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
    context.save();
    context.fillStyle = '#050b10aa';
    context.fillRect(building.x + 13, building.y + 14, building.w, building.h);
    context.fillStyle = '#0b131888';
    context.fillRect(building.x + 6, building.y + 7, building.w, building.h);
    context.fillStyle = shiftColor(building.color, -24);
    context.fillRect(building.x - 4, building.y - 4, building.w + 8, building.h + 8);
    const roofGradient = context.createLinearGradient(building.x, building.y, building.x + building.w, building.y + building.h);
    roofGradient.addColorStop(0, shiftColor(building.roof, 20));
    roofGradient.addColorStop(0.55, building.roof);
    roofGradient.addColorStop(1, shiftColor(building.roof, -22));
    context.fillStyle = roofGradient;
    context.fillRect(building.x + 4, building.y + 4, building.w - 8, building.h - 8);
    context.strokeStyle = '#8a969055';
    context.lineWidth = 1;
    context.strokeRect(building.x + 5.5, building.y + 5.5, building.w - 11, building.h - 11);
    context.strokeStyle = '#1d2a31';
    context.strokeRect(building.x + 10.5, building.y + 10.5, building.w - 21, building.h - 21);
    if (building.variant === 0 && building.w > 58 && building.h > 55) {
      const unitW = Math.min(29, building.w * 0.24);
      const unitH = Math.min(21, building.h * 0.2);
      const x = building.x + building.w * 0.6;
      const y = building.y + building.h * 0.24;
      context.fillStyle = '#26363d';
      context.fillRect(x + 3, y + 4, unitW, unitH);
      context.fillStyle = '#65747a';
      context.fillRect(x, y, unitW, unitH);
      context.strokeStyle = '#a1aaa5';
      context.strokeRect(x, y, unitW, unitH);
      context.beginPath(); context.arc(x + unitW / 2, y + unitH / 2, Math.min(unitW, unitH) * 0.28, 0, core.TAU); context.stroke();
      context.beginPath(); context.moveTo(x + unitW / 2, y + 3); context.lineTo(x + unitW / 2, y + unitH - 3); context.stroke();
    } else if (building.variant === 1 && building.w > 72 && building.h > 62) {
      context.fillStyle = '#183c50';
      context.strokeStyle = '#5f8b9c';
      for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const x = building.x + 17 + col * 18;
          const y = building.y + 18 + row * 15;
          if (x + 14 < building.x + building.w - 10 && y + 11 < building.y + building.h - 10) {
            context.fillRect(x, y, 14, 11);
            context.strokeRect(x, y, 14, 11);
          }
        }
      }
    } else if (building.variant === 2) {
      context.fillStyle = '#7db1b455';
      context.fillRect(building.x + 16, building.y + 16, Math.max(12, building.w * 0.28), 8);
      context.fillStyle = '#1d2c32';
      for (let x = building.x + 18; x < building.x + building.w - 15; x += 22) {
        context.beginPath(); context.arc(x, building.y + building.h * 0.62, 4, 0, core.TAU); context.fill();
      }
    } else if (building.w > 65 && building.h > 60) {
      context.fillStyle = '#315c3d';
      context.fillRect(building.x + 15, building.y + 15, building.w * 0.35, building.h * 0.25);
      context.fillStyle = '#5f7d4d';
      for (let i = 0; i < 5; i += 1) {
        context.beginPath();
        context.arc(building.x + 20 + i * 9, building.y + 21 + (i % 2) * 7, 4, 0, core.TAU);
        context.fill();
      }
    }
    if (building.lit) {
      context.shadowBlur = 5;
      context.shadowColor = '#e8d68a';
      context.fillStyle = '#f2d98d';
      for (let x = building.x + 13; x < building.x + building.w - 8; x += 21) {
        context.fillRect(x, building.y + building.h - 5, 9, 2);
      }
      context.shadowColor = '#69d9d0';
      context.fillStyle = '#8bd8d2';
      for (let y = building.y + 13; y < building.y + building.h - 8; y += 23) {
        context.fillRect(building.x + building.w - 5, y, 2, 8);
      }
    }
    context.shadowBlur = 0;
    context.globalAlpha = 0.42;
    context.fillStyle = '#d5ddd4';
    context.font = '7px Courier New';
    context.textAlign = 'left';
    context.fillText(building.code, building.x + 12, building.y + building.h - 13);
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
      context.fillText(sign.text, 0, 1);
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
    context.font = '900 25px Courier New';
    context.fillStyle = '#a7b89b20';
    context.fillText('H A R B O R', 420, 930);
    context.fillText('D O W N T O W N', 1380, 870);
    context.fillText('N E O N   D I S T R I C T', 1960, 930);
    context.font = '12px Courier New';
    context.fillStyle = '#c1d0bd35';
    context.fillText('SECTOR 01', 420, 952);
    context.fillText('SECTOR 02', 1380, 892);
    context.fillText('SECTOR 03', 1960, 952);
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
    const beam = ctx.createLinearGradient(18, 0, length, 0);
    beam.addColorStop(0, player ? '#fff2b538' : '#fff2b524');
    beam.addColorStop(0.45, player ? '#fff2b512' : '#fff2b50b');
    beam.addColorStop(1, '#fff2b500');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(17, -8);
    ctx.lineTo(length, -44);
    ctx.lineTo(length, 44);
    ctx.lineTo(17, 8);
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

  function drawVehicle(vehicle, player = false) {
    if (!visible(vehicle.x, vehicle.y, 70)) return;
    const point = screenPosition(vehicle.x, vehicle.y);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(vehicle.angle);
    ctx.fillStyle = '#02070b99';
    roundedRect(ctx, -23, -7, 48, 25, 6); ctx.fill();
    ctx.fillStyle = '#05090d';
    roundedRect(ctx, -16, -14, 11, 5, 2); ctx.fill();
    roundedRect(ctx, 7, -14, 11, 5, 2); ctx.fill();
    roundedRect(ctx, -16, 9, 11, 5, 2); ctx.fill();
    roundedRect(ctx, 7, 9, 11, 5, 2); ctx.fill();
    ctx.fillStyle = '#56636a';
    ctx.fillRect(-13, -14, 5, 1);
    ctx.fillRect(10, -14, 5, 1);
    ctx.fillRect(-13, 13, 5, 1);
    ctx.fillRect(10, 13, 5, 1);
    const body = ctx.createLinearGradient(0, -12, 0, 12);
    body.addColorStop(0, shiftColor(vehicle.color, 38));
    body.addColorStop(0.42, vehicle.color);
    body.addColorStop(1, shiftColor(vehicle.color, -38));
    ctx.fillStyle = body;
    roundedRect(ctx, -23, -11, 46, 22, 5); ctx.fill();
    ctx.strokeStyle = '#07111899';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = shiftColor(vehicle.color, -24);
    roundedRect(ctx, 0, -14, 6, 3, 1); ctx.fill();
    roundedRect(ctx, 0, 11, 6, 3, 1); ctx.fill();
    ctx.fillStyle = '#0d1c26';
    roundedRect(ctx, -14, -8, 8, 16, 2); ctx.fill();
    const glass = ctx.createLinearGradient(-5, -8, 12, 8);
    glass.addColorStop(0, '#284b5a');
    glass.addColorStop(0.5, '#8bc6bd');
    glass.addColorStop(1, '#173440');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.moveTo(5, -7); ctx.lineTo(13, -5); ctx.lineTo(13, 5); ctx.lineTo(5, 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shiftColor(vehicle.color, player ? 12 : -12);
    roundedRect(ctx, -6, -8, 12, 16, 2); ctx.fill();
    ctx.strokeStyle = '#e8f4e52e';
    ctx.beginPath(); ctx.moveTo(-18, -8); ctx.lineTo(16, -8); ctx.stroke();
    ctx.strokeStyle = '#07111888';
    ctx.beginPath(); ctx.moveTo(16, -9); ctx.lineTo(16, 9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-18, -9); ctx.lineTo(-18, 9); ctx.stroke();
    if (player) {
      ctx.fillStyle = '#1c2828';
      ctx.fillRect(-20, -2, 35, 4);
      ctx.fillStyle = '#e8eddf';
      ctx.font = '700 6px Courier New';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('07', -1, 0);
    }
    const braking = player && (controls.down || controls.handbrake);
    ctx.shadowBlur = braking ? 13 : 6;
    ctx.shadowColor = '#fff4bd';
    ctx.fillStyle = '#fff4bd';
    roundedRect(ctx, 19, -8, 4, 5, 1); ctx.fill();
    roundedRect(ctx, 19, 3, 4, 5, 1); ctx.fill();
    ctx.shadowColor = '#ff4038';
    ctx.fillStyle = braking ? '#ffb0a0' : '#ff6445';
    roundedRect(ctx, -23, -8, 3, 5, 1); ctx.fill();
    roundedRect(ctx, -23, 3, 3, 5, 1); ctx.fill();
    ctx.shadowBlur = 0;
    if (player && (controls.left || controls.right) && Math.sin(elapsed * 12) > 0) {
      ctx.fillStyle = '#ffb14a';
      ctx.fillRect(17, controls.left ? -11 : 9, 4, 2);
      ctx.fillRect(-21, controls.left ? -11 : 9, 4, 2);
    }
    if (vehicle.police) {
      ctx.fillStyle = '#17232b';
      ctx.fillRect(-18, -11, 18, 22);
      ctx.fillStyle = '#e8eddf';
      ctx.fillRect(-1, -11, 9, 22);
      const redFirst = Math.sin(vehicle.flash) > 0;
      ctx.shadowBlur = 12;
      ctx.shadowColor = redFirst ? '#ff4d5e' : '#5d8dff';
      ctx.fillStyle = redFirst ? '#ff4d5e' : '#5d8dff';
      ctx.fillRect(-5, -13, 10, 4);
      ctx.shadowColor = redFirst ? '#5d8dff' : '#ff4d5e';
      ctx.fillStyle = redFirst ? '#5d8dff' : '#ff4d5e';
      ctx.fillRect(-5, 9, 10, 4);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawPedestrians() {
    pedestrians.forEach((person) => {
      if (!person.active || !visible(person.x, person.y, 30)) return;
      const point = screenPosition(person.x, person.y);
      const bob = Math.sin(person.phase) * 1.5;
      ctx.fillStyle = '#050a0d77';
      ctx.beginPath(); ctx.ellipse(point.x + 2, point.y + 5, 6, 3, 0, 0, core.TAU); ctx.fill();
      ctx.fillStyle = person.color;
      ctx.beginPath(); ctx.arc(point.x, point.y + bob, 4.5, 0, core.TAU); ctx.fill();
      ctx.fillStyle = '#e7c39e';
      ctx.beginPath(); ctx.arc(point.x, point.y - 4 + bob, 3, 0, core.TAU); ctx.fill();
    });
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
      ctx.fillText(`${Math.round(core.distance(car.x, car.y, target.x, target.y) / 10)} M`, indicator.x, indicator.y + 25);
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
    if (reducedMotion || state !== 'playing' || Math.abs(car.speed) < 220) return;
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
    if (shake > 0 && !reducedMotion) {
      ctx.translate(Math.sin(weatherTime * 91) * shake, Math.cos(weatherTime * 73) * shake * 0.6);
    }
    drawWorld();
    drawNeonGlow();
    drawSkidMarks();
    traffic.forEach((vehicle) => drawHeadlights(vehicle));
    police.forEach((officer) => drawHeadlights(officer));
    drawHeadlights(car, true);
    drawMissionMarker();
    drawPedestrians();
    traffic.forEach((vehicle) => drawVehicle(vehicle));
    police.forEach((officer) => drawVehicle(officer));
    drawVehicle(car, true);
    drawParticles();
    ctx.restore();
    drawSpeedEffects();
    drawWeather();
    drawVignette();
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
    const speed = Math.round(Math.abs(car.speed) * 0.55);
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
    const active = soundEnabled && state === 'playing';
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
    if (state === 'playing') update(dt);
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
