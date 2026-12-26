export const SCENARIO_META = {
  bridge: { id: 'bridge', label: 'Bay Suspension Bridge' },
  treeAvenue: { id: 'treeAvenue', label: 'Twilight Tree Avenue' },
  powerlineHighway: { id: 'powerlineHighway', label: 'Powerline Overpass' },
  townStreet: { id: 'townStreet', label: 'Wet Town Street' },
  downtown: { id: 'downtown', label: 'Downtown Canyon' },
  poppyField: { id: 'poppyField', label: 'Poppy Meadow Dusk' },
  mistyCountryRoad: { id: 'mistyCountryRoad', label: 'Misty Country Road (B&W)' },
  pylonSteppe: { id: 'pylonSteppe', label: 'Pylon Steppe (B&W)' },
  sunsetStreet: { id: 'sunsetStreet', label: 'Calle del atardecer' },
  urbanRail: { id: 'urbanRail', label: 'Viaducto nocturno' },
};

export const DEFAULT_CONFIG = {
  formatVersion: 1,
  dayNight: {
    cycleEnabled: true,
    startHour: 22.4,
    cycleDurationSeconds: 180,
    headlightsMode: 'auto',
    headlightAutoThreshold: 0.35,
    headlightsInRain: true,
    headlightBeamIntensity: 1.15,
    overcastDayBrightness: 1.0,
    duskColorStrength: 1.05,
    nightDarkness: 1.0,
  },
  weather: {
    mode: 'auto',
    autoCycleSeconds: 95,
    rainIntensity: 0.72,
    cloudCover: 0.84,
    fogDensity: 0.56,
    roadWetness: 0.24,
    rainMaxWetness: 0.94,
    windshieldRain: 0.82,
    rainStreakDensity: 1.0,
    windStrength: 0.35,
    wipersMode: 'off',
    lightningEnabled: true,
    lightningFrequency: 1.0,
    thunderVolume: 1.0,
  },
  scenarios: {
    initialScenario: 'bridge',
    lockCurrentScenario: false,
    biomeLengthMeters: 780,
    transitionLengthMeters: 160,
    sequence: [
      'bridge',
      'treeAvenue',
      'powerlineHighway',
      'townStreet',
      'downtown',
      'mistyCountryRoad',
      'poppyField',
      'pylonSteppe',
      'sunsetStreet',
      'urbanRail',
    ],
    bridge: {
      cableLightIntensity: 1.0,
      cableLightSize: 1.0,
      streetLampIntensity: 1.0,
      fogBankBrightness: 1.15,
    },
    treeAvenue: {
      treeDensity: 1.0,
      treeScale: 1.0,
      trafficLightGlow: 1.0,
      duskOrangeCloud: 1.0,
      allowOncomingTraffic: true,
    },
    powerlineHighway: {
      treeDensity: 1.0,
      powerlineSpanDensity: 1.0,
      lampIntensity: 1.0,
      allowOncomingTraffic: false,
    },
    townStreet: {
      buildingDensity: 1.0,
      poleDensity: 1.0,
      windowGlow: 1.0,
      allowOncomingTraffic: true,
    },
    downtown: {
      skyscraperDensity: 1.0,
      skyscraperHeight: 1.0,
      neonSignGlow: 1.0,
      windowGlow: 1.0,
      urbanTrafficBoost: 1.45,
      allowOncomingTraffic: true,
    },
    poppyField: {
      flowerDensity: 1.0,
      flowerBendRadius: 1.95,
      flowerBendStrength: 1.25,
      walkFieldDepth: 34.0,
      pinkCloudIntensity: 1.0,
      countryTraffic: 0.15,
      allowOncomingTraffic: false,
    },
    mistyCountryRoad: {
      monochromeStrength: 1.0,
      fogIntensity: 1.0,
      propDensity: 1.0,
      silhouettesEnabled: true,
    },
    sunsetStreet: { houseDensity: 1.0, poleSpacingMeters: 42, allowOncomingTraffic: true },
    urbanRail: { towerDensity: 1.0, trainEnabled: true, allowOncomingTraffic: true },
    pylonSteppe: {
      monochromeStrength: 1.0,
      oliveSepiaTint: 1.0,
      pylonDensity: 1.0,
      skyStreaks: 1.0,
    },
  },
  physics: {
    initialSpeedMph: 76,
    maxSpeedMph: 140,
    reverseMaxMph: 24,
    accelerationPower: 12.5,
    brakingPower: 18.5,
    coastDrag: 0.18,
    steerSensitivity: 6.5,
    steerReturnRate: 8.5,
    maxHeadingAngleDeg: 13.8,
    wheelMaxTurnDeg: 62,
    suspensionPitchStrength: 1.0,
    suspensionRollStrength: 1.0,
    roadBobIntensity: 1.0,
    collisionShake: 1.0,
    walkSpeedMps: 4.8,
    walkEyeHeight: 1.66,
    doorTransitionSeconds: 1.15,
  },
  camera: {
    fov: 54,
    yawOffsetDeg: 2.98,
    pitchOffsetDeg: 0.69,
    eyeHeight: 1.24,
  },
  cockpit: {
    wheelScale: 1.0,
    wheelPosX: 0.048,
    wheelPosY: -0.176,
    wheelPosZ: -0.44,
    handGripAngleDeg: 126,
    gaugeBrightness: 1.0,
    spokeAccentIntensity: 1.0,
    cabinAmbient: 0.85,
    windshieldBounce: 1.35,
    windshieldHazeOpacity: 0.72,
  },
  optics: {
    renderScale: 1.0,
    cockpitBlurPasses: 4,
    cockpitBlurSpread: 1.52,
    worldSoftness: 0.72,
    bloomThreshold: 0.36,
    bloomIntensity: 0.62,
    halationWarmth: 1.0,
    barrelDistortion: 0.022,
    chromaticAberration: 0.0028,
    vignetteStrength: 0.18,
  },
  filmGrade: {
    exposure: 1.18,
    shadowLiftColor: '#271a0d',
    midtoneTintColor: '#c9ffd0',
    midtoneSageStrength: 0.76,
    highlightWarmth: 0.5,
    grainShadowIntensity: 0.095,
    grainHighlightIntensity: 0.032,
    grainFps: 24,
  },
  world: {
    mode: 'procedural',
    chunkSizeMeters: 120,
    chunkRadius: 4,
    sandboxRadius: 2,
    sandboxSeed: 2026,
    sandboxScenery: 'classic',
    sandboxSceneryRevision: 1,
    cableLightIntensity: 1.0,
    cableLightSize: 1.0,
    streetLampIntensity: 1.0,
    streetLampHaloScale: 1.0,
    fogBankBrightness: 1.15,
    skyDarkness: 1.0,
    asphaltBrightness: 1.0,
    headlightStrength: 0.62,
    headlightRange: 0.022,
    roadMistDensity: 0.68,
    trafficSignalsEnabled: false,
    trafficSignalCycleSeconds: 30,
    trafficDensity: 11,
    trafficMinSpeedMph: 60,
    trafficMaxSpeedMph: 84,
    taillightGlow: 0.92,
    roadSignsEnabled: true,
    roadSignSpacingMeters: 440,
    curveIntensity: 1.0,
    elevationIntensity: 1.0,
  },
  backdropPool: {
    enabled: true,
    lateralExtentMeters: 240,
    farSightMeters: 1020,
    terrainReliefHeight: 9.5,
    cityFillDensity: 1.0,
    forestFillDensity: 1.0,
    distantLightsIntensity: 1.0,
    waterReflectionStrength: 1.0,
  },
  audio: {
    enabled: true,
    masterVolume: 0.08,
    engineVolume: 1.0,
    windVolume: 1.0,
    rainVolume: 0.9,
    musicVolume: 0.72,
    npcVoiceVolume: 0.95,
  },
  npcAi: {
    enabled: true,
    density: 1.2,
    splatPointScale: 1.0,
    splatSoftness: 1.0,
    walkSpeedMps: 1.35,
    hostilityRadius: 18,
    panicSpeedMult: 2.4,
    hostileBehavior: 'retaliate_flee',
    talkRadius: 8.5,
    approvalAudioEnabled: true,
    hostileAudioEnabled: true,
    allowPlayerSidearm: true,
  },
  nuke: {
    enabled: false,
    triggerSeconds: 60,
    horizonDistanceMeters: 1400,
    flashIntensity: 1.0,
    mushroomScale: 1.0,
    shockwaveSpeed: 1.0,
    audioEnabled: true,
  },
};

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function deepMerge(base, patch) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!patch || typeof patch !== 'object') return out;
  for (const key of Object.keys(patch)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const val = patch[key];
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      base[key] &&
      typeof base[key] === 'object' &&
      !Array.isArray(base[key])
    ) {
      out[key] = deepMerge(base[key], val);
    } else if (val !== undefined) {
      out[key] = Array.isArray(val) ? [...val] : val;
    }
  }
  return out;
}

export function hexToRgb01(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) / 255,
      parseInt(clean[1] + clean[1], 16) / 255,
      parseInt(clean[2] + clean[2], 16) / 255,
    ];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [
      Number.isFinite(r) ? r : 0,
      Number.isFinite(g) ? g : 0,
      Number.isFinite(b) ? b : 0,
    ];
  }
  return [0, 0, 0];
}

// Validate every known setting recursively before it reaches the renderer. Keep
// unknown extension fields for older/custom configs, but reject wrong shapes,
// non-finite values and implicit null/boolean-to-number conversions.
function validateKnownSettings(value, defaults, path = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Sección inválida: ${path || 'configuración'}.`);
  for (const [key, val] of Object.entries(value)) {
    if (!Object.prototype.hasOwnProperty.call(defaults, key)) continue;
    const expected = defaults[key], name = path ? `${path}.${key}` : key;
    if (Array.isArray(expected)) {
      if (!Array.isArray(val) || val.length > 100 || val.some(item => typeof item !== 'string')) throw new Error(`Lista inválida: ${name}.`);
    } else if (expected && typeof expected === 'object') {
      validateKnownSettings(val, expected, name);
    } else if (typeof expected === 'number') {
      if ((typeof val !== 'number' && (typeof val !== 'string' || !val.trim())) || !Number.isFinite(Number(val)) || Math.abs(Number(val)) > 10000000) throw new Error(`Número inválido: ${name}.`);
    } else if (typeof val !== typeof expected) {
      throw new Error(`Tipo inválido: ${name}.`);
    }
  }
}
function normalizeKnownNumbers(value, defaults) {
  for (const [key, expected] of Object.entries(defaults)) {
    if (typeof expected === 'number') value[key] = Number(value[key]);
    else if (expected && typeof expected === 'object' && !Array.isArray(expected)) normalizeKnownNumbers(value[key], expected);
  }
}

// Versionless files are the original v1 format; future versions are rejected.
export function normalizeConfig(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('Configuración inválida.');
  if (json.formatVersion !== undefined && json.formatVersion !== 1) throw new Error('Versión de configuración no compatible.');
  validateKnownSettings(json, DEFAULT_CONFIG);
  const result = deepMerge(DEFAULT_CONFIG, json);
  normalizeKnownNumbers(result, DEFAULT_CONFIG);
  // This limit prevents an edited JSON from spawning unbounded traffic meshes.
  result.dayNight.startHour = ((result.dayNight.startHour % 24) + 24) % 24;
  result.optics.renderScale = Math.max(0.5, Math.min(1, result.optics.renderScale));
  result.world.trafficDensity = Math.max(0, Math.min(24, result.world.trafficDensity));
  result.scenarios.downtown.urbanTrafficBoost = Math.max(0, Math.min(3, result.scenarios.downtown.urbanTrafficBoost));
  result.scenarios.poppyField.countryTraffic = Math.max(0, Math.min(3, result.scenarios.poppyField.countryTraffic));
  if (!['auto','overcast','rain'].includes(result.weather.mode) || !['off','on','auto'].includes(result.weather.wipersMode) || !['off','on','auto'].includes(result.dayNight.headlightsMode)) throw new Error('Modo de clima o luces inválido.');
  const size = Number(result.world.chunkSizeMeters), radius = Number(result.world.chunkRadius);
  if (!Number.isFinite(size) || !Number.isFinite(radius)) throw new Error('Los parámetros de sectores deben ser números.');
  result.world.chunkSizeMeters = Math.max(50, Math.min(500, size));
  result.world.chunkRadius = Math.max(1, Math.min(10, Math.round(radius)));
  const sandboxRadius = Number(result.world.sandboxRadius), seed = Number(result.world.sandboxSeed);
  if (!Number.isFinite(sandboxRadius) || !Number.isSafeInteger(seed) || seed < 0 || seed > 2147483647) throw new Error('Semilla o radio sandbox inválido.');
  result.world.sandboxRadius = Math.max(1, Math.min(3, Math.round(sandboxRadius)));
  result.world.sandboxSeed = seed;
  if (typeof result.world.trafficSignalsEnabled !== 'boolean') throw new Error('Interruptor de semáforos inválido.');
  const signalCycle = Number(result.world.trafficSignalCycleSeconds);
  if (!Number.isFinite(signalCycle)) throw new Error('Ciclo de semáforos inválido.');
  result.world.trafficSignalCycleSeconds = Math.max(16, Math.min(120, signalCycle));
  result.world.sandboxSceneryRevision = Number(result.world.sandboxSceneryRevision);
  if (![1,2,3,4].includes(result.world.sandboxSceneryRevision)) throw new Error('Revisión de paisaje sandbox no compatible.');
  if (!['classic','cinematic',...Object.keys(SCENARIO_META)].includes(result.world.sandboxScenery)) throw new Error('Paisaje sandbox no compatible.');
  if (!['fixed','procedural','sandbox'].includes(result.world.mode)) throw new Error('Modo de mundo inválido.');
  result.formatVersion = 1;
  return result;
}

export async function loadExternalConfig(url = './config.json') {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return normalizeConfig(json);
  } catch (err) {
    console.warn('Could not fetch external config.json, falling back to defaults:', err);
    return deepClone(DEFAULT_CONFIG);
  }
}

export const EDITOR_SECTIONS = [
  {
    id: 'timeWeather',
    title: 'Day/Night & Rain',
    groups: [
      {
        label: 'Nuke Mode (Nuclear Test Event)',
        fields: [
          { path: 'nuke.enabled', label: 'Nuke Mode Active', type: 'toggle' },
          { path: 'nuke.triggerSeconds', label: 'Missile Arrival Delay', min: 5, max: 180, step: 1, unit: 's' },
          { path: 'nuke.horizonDistanceMeters', label: 'Horizon Ground Zero', min: 700, max: 1900, step: 50, unit: 'm' },
          { path: 'nuke.flashIntensity', label: 'Double-Flash Intensity', min: 0.3, max: 2.0, step: 0.05 },
          { path: 'nuke.mushroomScale', label: 'Mushroom Cloud Scale', min: 0.5, max: 1.8, step: 0.05 },
          { path: 'nuke.shockwaveSpeed', label: 'Shockwave Speed', min: 0.5, max: 2.0, step: 0.05 },
          { path: 'nuke.audioEnabled', label: 'Shockwave Audio', type: 'toggle' },
        ],
      },
      {
        label: 'Day / Night Cycle (Never Sunny)',
        fields: [
          { path: 'dayNight.cycleEnabled', label: 'Cycle Enabled', type: 'toggle' },
          { path: 'dayNight.startHour', label: 'Time of Day', min: 0, max: 23.95, step: 0.05, unit: 'h' },
          { path: 'dayNight.cycleDurationSeconds', label: 'Full Cycle Length', min: 20, max: 600, step: 5, unit: 's' },
          {
            path: 'dayNight.headlightsMode',
            label: 'Car Headlights',
            type: 'select',
            options: [
              { value: 'auto', label: 'Auto (Night & Rain)' },
              { value: 'on', label: 'Always On' },
              { value: 'off', label: 'Off' },
            ],
          },
          { path: 'dayNight.headlightAutoThreshold', label: 'Auto Headlight Darkness', min: 0.05, max: 0.9, step: 0.05 },
          { path: 'dayNight.headlightsInRain', label: 'Headlights On in Rain', type: 'toggle' },
          { path: 'dayNight.headlightBeamIntensity', label: 'Headlight Beam Power', min: 0, max: 2.5, step: 0.05 },
          { path: 'dayNight.overcastDayBrightness', label: 'Overcast Day Brightness', min: 0.4, max: 2.0, step: 0.05 },
          { path: 'dayNight.duskColorStrength', label: 'Dusk Color Richness', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'dayNight.nightDarkness', label: 'Night Sky Depth', min: 0.4, max: 2.0, step: 0.05 },
        ],
      },
      {
        label: 'Weather System (Overcast & Rain)',
        fields: [
          {
            path: 'weather.mode',
            label: 'Weather Mode',
            type: 'select',
            options: [
              { value: 'auto', label: 'Auto (Overcast <-> Rain)' },
              { value: 'overcast', label: 'Overcast Cloudy' },
              { value: 'rain', label: 'Rainstorm' },
            ],
          },
          { path: 'weather.autoCycleSeconds', label: 'Auto Weather Cycle', min: 20, max: 300, step: 5, unit: 's' },
          { path: 'weather.rainIntensity', label: 'Rain Intensity', min: 0, max: 1.5, step: 0.04 },
          { path: 'weather.cloudCover', label: 'Cloud Density', min: 0.45, max: 1.0, step: 0.02 },
          { path: 'weather.fogDensity', label: 'Atmospheric Haze', min: 0, max: 1.4, step: 0.04 },
          { path: 'weather.roadWetness', label: 'Base Asphalt Wetness', min: 0, max: 1.0, step: 0.02 },
          { path: 'weather.rainMaxWetness', label: 'Wetness in Rain', min: 0.2, max: 1.0, step: 0.02 },
          { path: 'weather.windshieldRain', label: 'Windshield Raindrops', min: 0, max: 1.5, step: 0.04 },
          { path: 'weather.rainStreakDensity', label: '3D Rain Streaks', min: 0, max: 2.0, step: 0.05 },
          { path: 'weather.windStrength', label: 'Crosswind Angle', min: -1.0, max: 1.0, step: 0.05 },
          {
            path: 'weather.wipersMode',
            label: 'Windshield Wipers',
            type: 'select',
            options: [
              { value: 'off', label: 'Hidden (Clean Photo)' },
              { value: 'auto', label: 'Auto in Rain' },
              { value: 'on', label: 'Always Active' },
            ],
          },
          { path: 'weather.lightningEnabled', label: 'Lightning & Thunder', type: 'toggle' },
          { path: 'weather.lightningFrequency', label: 'Lightning Frequency', min: 0.2, max: 2.5, step: 0.1 },
          { path: 'weather.thunderVolume', label: 'Thunder Volume', min: 0, max: 2.0, step: 0.05 },
        ],
      },
    ],
  },
  {
    id: 'npcAi',
    title: 'NPC AI',
    groups: [
      {
        label: 'Gaussian Splatting Pedestrians (Building Zones)',
        fields: [
          { path: 'npcAi.enabled', label: 'NPC Population Active', type: 'toggle' },
          { path: 'npcAi.density', label: 'Pedestrian Density', min: 0, max: 3.0, step: 0.1 },
          { path: 'npcAi.splatPointScale', label: 'Gaussian Splat Size', min: 0.4, max: 2.2, step: 0.05 },
          { path: 'npcAi.splatSoftness', label: 'Splat Anisotropic Softness', min: 0.3, max: 1.8, step: 0.05 },
        ],
      },
      {
        label: 'AI Reactions, Speech (T) & Weapons (1)',
        fields: [
          { path: 'npcAi.walkSpeedMps', label: 'Stroll Speed', min: 0.5, max: 3.5, step: 0.05, unit: 'm/s' },
          {
            path: 'npcAi.hostileBehavior',
            label: 'Weapon/Violence Reaction',
            type: 'select',
            options: [
              { value: 'retaliate_flee', label: 'Shout Hostile & Back Away' },
              { value: 'confront', label: 'Confront & Chase Threat' },
              { value: 'panic', label: 'Panic & Scatter' },
            ],
          },
          { path: 'npcAi.hostilityRadius', label: 'Threat Detection Radius', min: 6, max: 35, step: 1, unit: 'm' },
          { path: 'npcAi.panicSpeedMult', label: 'Hostile/Run Speed Mult', min: 1.2, max: 4.0, step: 0.1 },
          { path: 'npcAi.talkRadius', label: 'Talk Distance (T Key)', min: 2.0, max: 10.0, step: 0.5, unit: 'm' },
          { path: 'npcAi.approvalAudioEnabled', label: 'Friendly Approval Voice', type: 'toggle' },
          { path: 'npcAi.hostileAudioEnabled', label: 'Hostile Reaction Voice', type: 'toggle' },
          { path: 'npcAi.allowPlayerSidearm', label: 'Enable Sidearm on Foot (1 Key)', type: 'toggle' },
        ],
      },
    ],
  },
  {
    id: 'scenarios',
    title: 'Scenarios',
    groups: [
      {
        label: 'Generative Route Progression',
        fields: [
          {
            path: 'scenarios.initialScenario',
            label: 'Starting Scenario',
            type: 'select',
            options: [
              { value: 'bridge', label: 'Bay Suspension Bridge' },
              { value: 'treeAvenue', label: 'Twilight Tree Avenue' },
              { value: 'powerlineHighway', label: 'Powerline Overpass' },
              { value: 'townStreet', label: 'Wet Town Street' },
              { value: 'downtown', label: 'Downtown Canyon' },
              { value: 'poppyField', label: 'Poppy Meadow Dusk' },
              { value: 'mistyCountryRoad', label: 'Misty Country Road (B&W)' },
              { value: 'pylonSteppe', label: 'Pylon Steppe (B&W)' },
              { value: 'sunsetStreet', label: 'Calle del atardecer' },
              { value: 'urbanRail', label: 'Viaducto nocturno' },
            ],
          },
          { path: 'scenarios.lockCurrentScenario', label: 'Lock Starting Scenario', type: 'toggle' },
          { path: 'scenarios.biomeLengthMeters', label: 'Scenario Length', min: 240, max: 2000, step: 20, unit: 'm' },
          { path: 'scenarios.transitionLengthMeters', label: 'Arrival Blend Zone', min: 60, max: 360, step: 10, unit: 'm' },
        ],
      },
      {
        label: 'Second-Hand Backdrop Pool (Side Fill & Horizon)',
        fields: [
          { path: 'backdropPool.enabled', label: 'Backdrop Pool Enabled', type: 'toggle' },
          { path: 'backdropPool.lateralExtentMeters', label: 'Lateral Fill Width', min: 80, max: 360, step: 10, unit: 'm' },
          { path: 'backdropPool.farSightMeters', label: 'Forward Horizon Range', min: 500, max: 1300, step: 20, unit: 'm' },
          { path: 'backdropPool.terrainReliefHeight', label: 'Side Hill Relief', min: 0, max: 24, step: 0.5, unit: 'm' },
          { path: 'backdropPool.cityFillDensity', label: '2nd-Hand City Blocks', min: 0, max: 2.0, step: 0.05 },
          { path: 'backdropPool.forestFillDensity', label: '2nd-Hand Forest Masses', min: 0, max: 2.0, step: 0.05 },
          { path: 'backdropPool.distantLightsIntensity', label: 'Distant Coast/City Lights', min: 0, max: 2.5, step: 0.05 },
          { path: 'backdropPool.waterReflectionStrength', label: 'Bridge Water Reflection', min: 0, max: 2.5, step: 0.05 },
        ],
      },
      {
        label: '1 · Bay Bridge (Photo 0)',
        fields: [
          { path: 'scenarios.bridge.cableLightIntensity', label: 'Cable Lights', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.bridge.cableLightSize', label: 'Cable Light Size', min: 0.3, max: 2.2, step: 0.05 },
          { path: 'scenarios.bridge.fogBankBrightness', label: 'Left Mist Bank', min: 0, max: 2.2, step: 0.05 },
        ],
      },
      {
        label: '2 · Twilight Tree Avenue (Photo 1)',
        fields: [
          { path: 'scenarios.treeAvenue.treeDensity', label: 'Tree Tunnel Density', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.treeAvenue.treeScale', label: 'Tree Canopy Scale', min: 0.5, max: 1.8, step: 0.05 },
          { path: 'scenarios.treeAvenue.trafficLightGlow', label: 'Red Signal Glow', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.treeAvenue.duskOrangeCloud', label: 'Orange Sunset Cloud', min: 0, max: 2.0, step: 0.05 },
          { path: 'scenarios.treeAvenue.allowOncomingTraffic', label: 'Oncoming Lane Traffic', type: 'toggle' },
        ],
      },
      {
        label: '3 · Powerline Overpass (Photo 2)',
        fields: [
          { path: 'scenarios.powerlineHighway.treeDensity', label: 'Forest Edge Density', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.powerlineHighway.powerlineSpanDensity', label: 'Overhead Wire Spans', min: 0, max: 2.0, step: 0.1 },
          { path: 'scenarios.powerlineHighway.lampIntensity', label: 'Tall Amber Lamps', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.powerlineHighway.allowOncomingTraffic', label: 'Oncoming Lane Traffic', type: 'toggle' },
        ],
      },
      {
        label: '4 · Wet Town Street (Photo 3)',
        fields: [
          { path: 'scenarios.townStreet.buildingDensity', label: 'Brick Storefronts', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.townStreet.poleDensity', label: 'Utility Poles & Wires', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.townStreet.windowGlow', label: 'Window Light Glow', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.townStreet.allowOncomingTraffic', label: 'Oncoming Headlights', type: 'toggle' },
        ],
      },
      {
        label: '5 · Downtown Canyon (Photo 4)',
        fields: [
          { path: 'scenarios.downtown.skyscraperDensity', label: 'Tower Density', min: 0.3, max: 2.0, step: 0.05 },
          { path: 'scenarios.downtown.skyscraperHeight', label: 'Tower Height Scale', min: 0.4, max: 2.0, step: 0.05 },
          { path: 'scenarios.downtown.neonSignGlow', label: 'Street Sign Glow', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.downtown.windowGlow', label: 'Skyscraper Windows', min: 0, max: 2.5, step: 0.05 },
          { path: 'scenarios.downtown.urbanTrafficBoost', label: 'Urban Traffic Density', min: 0.5, max: 2.5, step: 0.05 },
          { path: 'scenarios.downtown.allowOncomingTraffic', label: 'Oncoming City Traffic', type: 'toggle' },
        ],
      },
      {
        label: '6 · Poppy Meadow Dusk (Walkable Flowers)',
        fields: [
          { path: 'scenarios.poppyField.flowerDensity', label: 'Poppy & Grass Density', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.poppyField.flowerBendRadius', label: 'Foot Sway Radius', min: 0.8, max: 4.5, step: 0.1, unit: 'm' },
          { path: 'scenarios.poppyField.flowerBendStrength', label: 'Foot Bend Force', min: 0.2, max: 2.5, step: 0.05 },
          { path: 'scenarios.poppyField.walkFieldDepth', label: 'Walkable Meadow Depth', min: 10, max: 70, step: 2, unit: 'm' },
          { path: 'scenarios.poppyField.pinkCloudIntensity', label: 'Pink Horizon Cloud', min: 0, max: 2.0, step: 0.05 },
          { path: 'scenarios.poppyField.countryTraffic', label: 'Rural Traffic', min: 0, max: 1.0, step: 0.05 },
        ],
      },
      {
        label: '7 · Misty Country Road (Near B&W)',
        fields: [
          { path: 'scenarios.mistyCountryRoad.monochromeStrength', label: 'Near-B&W Desat', min: 0, max: 1.2, step: 0.04 },
          { path: 'scenarios.mistyCountryRoad.fogIntensity', label: 'Road Mist Intensity', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.mistyCountryRoad.propDensity', label: 'Barriers & Signs', min: 0.2, max: 2.0, step: 0.05 },
          { path: 'scenarios.mistyCountryRoad.silhouettesEnabled', label: 'Misty Roadside Figures', type: 'toggle' },
        ],
      },
      {
        label: '8 · Pylon Steppe (Near B&W)',
        fields: [
          { path: 'scenarios.pylonSteppe.monochromeStrength', label: 'Near-B&W Desat', min: 0, max: 1.2, step: 0.04 },
          { path: 'scenarios.pylonSteppe.oliveSepiaTint', label: 'Olive-Sepia Cast', min: 0, max: 1.5, step: 0.05 },
          { path: 'scenarios.pylonSteppe.pylonDensity', label: 'Pylon & Wire Density', min: 0.2, max: 1.8, step: 0.05 },
          { path: 'scenarios.pylonSteppe.skyStreaks', label: 'Overcast Sky Streaks', min: 0, max: 1.8, step: 0.05 },
        ],
      },
      {
        label: '9 · Calle del atardecer',
        fields: [
          { path: 'scenarios.sunsetStreet.houseDensity', label: 'Densidad de casas', min: 0.3, max: 2, step: 0.1 },
          { path: 'scenarios.sunsetStreet.poleSpacingMeters', label: 'Separación de postes', min: 25, max: 80, step: 1, unit: 'm' },
          { path: 'scenarios.sunsetStreet.allowOncomingTraffic', label: 'Tráfico de frente', type: 'toggle' },
        ],
      },
      {
        label: '10 · Viaducto nocturno',
        fields: [
          { path: 'scenarios.urbanRail.towerDensity', label: 'Densidad de edificios', min: 0.3, max: 2, step: 0.1 },
          { path: 'scenarios.urbanRail.trainEnabled', label: 'Tren en movimiento', type: 'toggle' },
          { path: 'scenarios.urbanRail.allowOncomingTraffic', label: 'Tráfico de frente', type: 'toggle' },
        ],
      },
    ],
  },
  {
    id: 'gamefeel',
    title: 'Gamefeel',
    groups: [
      {
        label: 'Speed & Drivetrain',
        fields: [
          { path: 'physics.initialSpeedMph', label: 'Spawn Speed', min: 0, max: 130, step: 1, unit: 'mph' },
          { path: 'physics.maxSpeedMph', label: 'Top Speed', min: 50, max: 220, step: 1, unit: 'mph' },
          { path: 'physics.reverseMaxMph', label: 'Max Reverse', min: 8, max: 45, step: 1, unit: 'mph' },
          { path: 'physics.accelerationPower', label: 'Throttle Power', min: 3, max: 32, step: 0.5 },
          { path: 'physics.brakingPower', label: 'Brake Power', min: 5, max: 40, step: 0.5 },
          { path: 'physics.coastDrag', label: 'Coast Drag', min: 0, max: 2.5, step: 0.02 },
        ],
      },
      {
        label: 'Steering & Suspension',
        fields: [
          { path: 'physics.steerSensitivity', label: 'Steer Response', min: 1.5, max: 16, step: 0.25 },
          { path: 'physics.steerReturnRate', label: 'Centering Speed', min: 1.5, max: 18, step: 0.25 },
          { path: 'physics.maxHeadingAngleDeg', label: 'Max Lane Angle', min: 4, max: 28, step: 0.2, unit: 'deg' },
          { path: 'physics.wheelMaxTurnDeg', label: 'Wheel Visual Lock', min: 20, max: 135, step: 1, unit: 'deg' },
          { path: 'physics.suspensionPitchStrength', label: 'Accel/Brake Pitch', min: 0, max: 3, step: 0.05 },
          { path: 'physics.suspensionRollStrength', label: 'Corner Body Roll', min: 0, max: 3, step: 0.05 },
          { path: 'physics.roadBobIntensity', label: 'Road Vibration', min: 0, max: 3, step: 0.05 },
          { path: 'physics.collisionShake', label: 'Impact Shake', min: 0, max: 3, step: 0.05 },
        ],
      },
      {
        label: 'On-Foot Exploration (F Key)',
        fields: [
          { path: 'physics.walkSpeedMps', label: 'Walk Speed', min: 1.5, max: 12, step: 0.2, unit: 'm/s' },
          { path: 'physics.walkEyeHeight', label: 'Standing Eye Height', min: 1.2, max: 2.1, step: 0.02, unit: 'm' },
          { path: 'physics.doorTransitionSeconds', label: 'Exit/Enter Transition', min: 0.5, max: 2.4, step: 0.05, unit: 's' },
        ],
      },
      {
        label: 'Driver Camera',
        fields: [
          { path: 'camera.fov', label: 'Field of View', min: 35, max: 85, step: 0.5, unit: 'deg' },
          { path: 'camera.yawOffsetDeg', label: 'Camera Yaw Offset', min: -12, max: 12, step: 0.1, unit: 'deg' },
          { path: 'camera.pitchOffsetDeg', label: 'Camera Pitch Offset', min: -8, max: 10, step: 0.1, unit: 'deg' },
          { path: 'camera.eyeHeight', label: 'Eye Height', min: 0.9, max: 1.8, step: 0.02, unit: 'm' },
        ],
      },
    ],
  },
  {
    id: 'optics',
    title: 'Optics & Film',
    groups: [
      {
        label: 'Shallow Depth of Field & Lens',
        fields: [
          { path: 'optics.renderScale', label: 'Resolución interna', min: 0.5, max: 1, step: 0.05 },
          { path: 'optics.cockpitBlurPasses', label: 'DoF Blur Passes', min: 0, max: 6, step: 1 },
          { path: 'optics.cockpitBlurSpread', label: 'Interior Blur Radius', min: 0, max: 3.2, step: 0.04 },
          { path: 'optics.worldSoftness', label: 'Exterior Softness', min: 0, max: 2.0, step: 0.04 },
          { path: 'optics.bloomThreshold', label: 'Bloom Threshold', min: 0.08, max: 0.95, step: 0.02 },
          { path: 'optics.bloomIntensity', label: 'Bloom Intensity', min: 0, max: 2.0, step: 0.02 },
          { path: 'optics.halationWarmth', label: 'Halation Warmth', min: 0, max: 2.5, step: 0.05 },
          { path: 'optics.barrelDistortion', label: 'Barrel Distortion', min: -0.05, max: 0.12, step: 0.002 },
          { path: 'optics.chromaticAberration', label: 'Chromatic Aberration', min: 0, max: 0.015, step: 0.0002 },
          { path: 'optics.vignetteStrength', label: 'Vignette Darkness', min: 0, max: 0.85, step: 0.02 },
        ],
      },
      {
        label: '35mm Film Color & Grain',
        fields: [
          { path: 'filmGrade.exposure', label: 'Exposure', min: 0.4, max: 2.5, step: 0.02 },
          { path: 'filmGrade.shadowLiftColor', label: 'Shadow Lift Floor', type: 'color' },
          { path: 'filmGrade.midtoneTintColor', label: 'Midtone Cast', type: 'color' },
          { path: 'filmGrade.midtoneSageStrength', label: 'Midtone Cast Mix', min: 0, max: 1.5, step: 0.02 },
          { path: 'filmGrade.highlightWarmth', label: 'Highlight Warmth', min: 0, max: 1.5, step: 0.02 },
          { path: 'filmGrade.grainShadowIntensity', label: 'Shadow Grain', min: 0, max: 0.28, step: 0.004 },
          { path: 'filmGrade.grainHighlightIntensity', label: 'Highlight Grain', min: 0, max: 0.16, step: 0.004 },
          { path: 'filmGrade.grainFps', label: 'Grain Cadence', min: 6, max: 60, step: 1, unit: 'fps' },
        ],
      },
    ],
  },
  {
    id: 'world',
    title: 'World & Cabin',
    groups: [
      {
        label: 'Global Road, Traffic & Curves',
        fields: [
          { path: 'world.streetLampIntensity', label: 'Streetlamp Glow', min: 0, max: 2.5, step: 0.05 },
          { path: 'world.streetLampHaloScale', label: 'Streetlamp Halo', min: 0.3, max: 2.2, step: 0.05 },
          { path: 'world.asphaltBrightness', label: 'Asphalt Brightness', min: 0.2, max: 2.5, step: 0.05 },
          { path: 'world.headlightStrength', label: 'Headlight Intensity', min: 0, max: 2.2, step: 0.04 },
          { path: 'world.headlightRange', label: 'Headlight Falloff', min: 0.006, max: 0.055, step: 0.001 },
          { path: 'world.roadMistDensity', label: 'Horizon Fog Mix', min: 0, max: 1.2, step: 0.02 },
          { path: 'world.roadSignsEnabled', label: 'Green Road Signs', type: 'toggle' },
          { path: 'world.chunkSizeMeters', label: 'Tamaño de sector (mundo fijo)', min: 50, max: 500, step: 10, unit: 'm' },
          { path: 'world.chunkRadius', label: 'Radio de sectores (mundo fijo)', min: 1, max: 10, step: 1 },
          { path: 'world.sandboxRadius', label: 'Radio de sectores sandbox', min: 1, max: 3, step: 1 },
          { path: 'world.sandboxSeed', label: 'Semilla sandbox', min: 0, max: 999999, step: 1 },
          {path:'world.sandboxSceneryRevision', label:'Revisión del paisaje 2D', type:'select', options:[{value:1,label:'v1 compatible'},{value:2,label:'v2 configuración ampliada'},{value:3,label:'v3 decorado compartido'},{value:4,label:'v4 escenarios enriquecidos'}]},
          { path: 'world.sandboxScenery', label: 'Paisaje sandbox 2D', type: 'select', options: [ {value:'classic',label:'Ciudad original'}, {value:'cinematic',label:'Secuencia cinematográfica 2D'}, ...Object.values(SCENARIO_META).map(s=>({value:s.id,label:s.label})) ] },
          { path: 'world.roadSignSpacingMeters', label: 'Road Sign Spacing', min: 180, max: 1200, step: 20, unit: 'm' },
          { path: 'world.trafficSignalsEnabled', label: 'Semáforos 2D', type: 'toggle' },
          { path: 'world.trafficSignalCycleSeconds', label: 'Ciclo semáforos 2D', min: 16, max: 120, step: 1, unit: 's' },
          { path: 'world.trafficDensity', label: 'Traffic Cars', min: 2, max: 24, step: 1 },
          { path: 'world.trafficMinSpeedMph', label: 'Traffic Min Speed', min: 30, max: 90, step: 1, unit: 'mph' },
          { path: 'world.trafficMaxSpeedMph', label: 'Traffic Max Speed', min: 50, max: 120, step: 1, unit: 'mph' },
          { path: 'world.taillightGlow', label: 'Taillight Bloom', min: 0, max: 2.0, step: 0.04 },
          { path: 'world.curveIntensity', label: 'Road Curves Scale', min: 0, max: 2.5, step: 0.05 },
          { path: 'world.elevationIntensity', label: 'Road Hills Scale', min: 0, max: 2.5, step: 0.05 },
        ],
      },
      {
        label: 'Cockpit, Wheel & Audio',
        fields: [
          { path: 'cockpit.wheelScale', label: 'Wheel Size', min: 0.7, max: 1.35, step: 0.01 },
          { path: 'cockpit.wheelPosX', label: 'Wheel Offset X', min: -0.1, max: 0.18, step: 0.002, unit: 'm' },
          { path: 'cockpit.wheelPosY', label: 'Wheel Offset Y', min: -0.28, max: -0.06, step: 0.002, unit: 'm' },
          { path: 'cockpit.wheelPosZ', label: 'Wheel Depth Z', min: -0.62, max: -0.28, step: 0.005, unit: 'm' },
          { path: 'cockpit.handGripAngleDeg', label: 'Hand Grip Angle', min: 70, max: 175, step: 1, unit: 'deg' },
          { path: 'cockpit.gaugeBrightness', label: 'Cluster Brightness', min: 0, max: 2.0, step: 0.04 },
          { path: 'cockpit.spokeAccentIntensity', label: 'Silver Trim Glow', min: 0, max: 2.0, step: 0.05 },
          { path: 'cockpit.cabinAmbient', label: 'Cabin Ambient', min: 0, max: 3.0, step: 0.05 },
          { path: 'cockpit.windshieldBounce', label: 'Pillar Light Bounce', min: 0, max: 3.0, step: 0.05 },
          { path: 'cockpit.windshieldHazeOpacity', label: 'Windshield Mist', min: 0, max: 1.5, step: 0.04 },
          { path: 'audio.enabled', label: 'Audio Enabled', type: 'toggle' },
          { path: 'audio.masterVolume', label: 'Master Volume', min: 0, max: 0.4, step: 0.01 },
          { path: 'audio.engineVolume', label: 'Engine Purr', min: 0, max: 2.0, step: 0.05 },
          { path: 'audio.windVolume', label: 'Road & Wind', min: 0, max: 2.0, step: 0.05 },
          { path: 'audio.rainVolume', label: 'Rain Audio', min: 0, max: 2.0, step: 0.05 },
          { path: 'audio.musicVolume', label: 'Car Stereo (/music/*.mp3)', min: 0, max: 1.5, step: 0.05 },
          { path: 'audio.npcVoiceVolume', label: 'NPC Voice Audio', min: 0, max: 2.0, step: 0.05 },
        ],
      },
    ],
  },
];

export const PRESETS = {
  'Photo 0 — Night Bridge (Default)': deepClone(DEFAULT_CONFIG),
  'Photo 1 — Twilight Tree Avenue': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 19.35, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', roadWetness: 0.16, windshieldRain: 0.0 },
    scenarios: { initialScenario: 'treeAvenue' },
    optics: { bloomIntensity: 0.55, cockpitBlurSpread: 1.5 },
    filmGrade: {
      exposure: 1.18,
      shadowLiftColor: '#0c1113',
      midtoneTintColor: '#bfe3e8',
      midtoneSageStrength: 0.35,
      grainShadowIntensity: 0.065,
    },
  }),
  'Photo 2 — Dusk Powerlines': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 18.45, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', roadWetness: 0.14, windshieldRain: 0.0 },
    scenarios: { initialScenario: 'powerlineHighway' },
    optics: { bloomIntensity: 0.72, halationWarmth: 1.55, worldSoftness: 0.85 },
    filmGrade: {
      exposure: 1.24,
      shadowLiftColor: '#121815',
      midtoneTintColor: '#e4c8c4',
      midtoneSageStrength: 0.45,
      grainShadowIntensity: 0.095,
    },
  }),
  'Photo 3 — Wet Town Sunset': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 18.85, cycleEnabled: false, headlightsMode: 'on' },
    weather: { mode: 'overcast', roadWetness: 0.92, windshieldRain: 0.35 },
    scenarios: { initialScenario: 'townStreet' },
    optics: { bloomIntensity: 0.78, halationWarmth: 1.65, worldSoftness: 0.8 },
    filmGrade: {
      exposure: 1.22,
      shadowLiftColor: '#1a1116',
      midtoneTintColor: '#e0b8c8',
      midtoneSageStrength: 0.42,
      highlightWarmth: 0.85,
      grainShadowIntensity: 0.075,
    },
  }),
  'Photo 4 — Downtown Rush Rain': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 18.85, cycleEnabled: false, headlightsMode: 'on' },
    weather: { mode: 'rain', rainIntensity: 0.75, roadWetness: 0.88, windshieldRain: 0.75 },
    scenarios: { initialScenario: 'downtown' },
    optics: { bloomIntensity: 0.85, halationWarmth: 1.5, worldSoftness: 1.05, chromaticAberration: 0.0042 },
    filmGrade: {
      exposure: 1.16,
      shadowLiftColor: '#1a1210',
      midtoneTintColor: '#dcbac0',
      midtoneSageStrength: 0.42,
      grainShadowIntensity: 0.08,
    },
  }),
  'Overcast Morning Drive': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 11.2, cycleEnabled: true, headlightsMode: 'auto' },
    weather: { mode: 'overcast', cloudCover: 0.92, fogDensity: 0.72, roadWetness: 0.32 },
    filmGrade: {
      exposure: 1.08,
      shadowLiftColor: '#14191b',
      midtoneTintColor: '#d0dde0',
      midtoneSageStrength: 0.38,
      grainShadowIntensity: 0.05,
    },
  }),
  'Midnight Rainstorm': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 23.5, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'rain', rainIntensity: 1.15, roadWetness: 0.96, windshieldRain: 1.1, wipersMode: 'auto' },
    optics: { bloomIntensity: 0.82, worldSoftness: 0.9 },
  }),
  'Photo 5 — Poppy Meadow Dusk (Walkable)': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 19.35, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', roadWetness: 0.08, windshieldRain: 0.0 },
    scenarios: { initialScenario: 'poppyField', lockCurrentScenario: true },
    optics: { bloomIntensity: 0.65, halationWarmth: 1.4, worldSoftness: 0.72 },
    filmGrade: {
      exposure: 1.16,
      shadowLiftColor: '#1a1114',
      midtoneTintColor: '#e2bac4',
      midtoneSageStrength: 0.36,
      grainShadowIntensity: 0.11,
    },
  }),
  'Photo 6 — Misty Country Road (Near B&W)': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 15.8, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', fogDensity: 0.95, roadWetness: 0.25, windshieldRain: 0.0 },
    scenarios: { initialScenario: 'mistyCountryRoad', lockCurrentScenario: true },
    optics: { bloomIntensity: 0.38, worldSoftness: 0.9, vignetteStrength: 0.32 },
    filmGrade: {
      exposure: 1.14,
      shadowLiftColor: '#121314',
      midtoneTintColor: '#d4d6d8',
      midtoneSageStrength: 0.25,
      grainShadowIntensity: 0.125,
    },
  }),
  'Foto 8 — Calle al atardecer rojo': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 19.0, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', roadWetness: 0.12, windshieldRain: 0 },
    scenarios: { initialScenario: 'sunsetStreet', lockCurrentScenario: true },
    filmGrade: { exposure: 1.2, shadowLiftColor: '#1a1016', midtoneTintColor: '#e3a4a6', midtoneSageStrength: 0.28 },
  }),
  'Foto 9 — Tren en la ciudad nocturna': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 23.2, cycleEnabled: false, headlightsMode: 'on' },
    weather: { mode: 'overcast', roadWetness: 0.25, windshieldRain: 0 },
    scenarios: { initialScenario: 'urbanRail', lockCurrentScenario: true },
    filmGrade: { exposure: 1.2, shadowLiftColor: '#101813', midtoneTintColor: '#b6d9c8', grainShadowIntensity: 0.1 },
  }),
  'Photo 7 — Pylon Steppe (Near B&W)': deepMerge(DEFAULT_CONFIG, {
    dayNight: { startHour: 16.5, cycleEnabled: false, headlightsMode: 'auto' },
    weather: { mode: 'overcast', fogDensity: 0.82, roadWetness: 0.12, windshieldRain: 0.0 },
    scenarios: { initialScenario: 'pylonSteppe', lockCurrentScenario: true },
    optics: { bloomIntensity: 0.32, worldSoftness: 0.78, vignetteStrength: 0.28 },
    filmGrade: {
      exposure: 1.12,
      shadowLiftColor: '#151811',
      midtoneTintColor: '#d0d2bc',
      midtoneSageStrength: 0.32,
      grainShadowIntensity: 0.118,
    },
  }),
};
