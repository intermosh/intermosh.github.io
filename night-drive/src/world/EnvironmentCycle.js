import * as THREE from 'three';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpColor(out, a, b, t) {
  out.setRGB(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
  return out;
}

// Photo-referenced twilight palettes per scenario (linear-friendly RGB ratios)
const DUSK_PALETTES = {
  sunsetStreet: {zenith:[0.13,0.065,0.16], mid:[0.38,0.14,0.25], horizon:[0.68,0.22,0.27], mist:[0.33,0.14,0.21], orangeCloud:0.0, pinkCloud:0.75},
  urbanRail: {zenith:[0.04,0.055,0.045], mid:[0.07,0.09,0.07], horizon:[0.11,0.14,0.11], mist:[0.11,0.14,0.12], orangeCloud:0},
  bridge: {
    zenith: [0.05, 0.08, 0.07],
    mid: [0.09, 0.14, 0.11],
    horizon: [0.16, 0.24, 0.19],
    mist: [0.22, 0.34, 0.26],
    orangeCloud: 0.0,
  },
  treeAvenue: {
    // Photo 1: deep twilight teal with burning orange-red lone cloud
    zenith: [0.012, 0.11, 0.16],
    mid: [0.018, 0.13, 0.18],
    horizon: [0.05, 0.17, 0.21],
    mist: [0.04, 0.14, 0.17],
    orangeCloud: 1.0,
  },
  powerlineHighway: {
    // Photo 2: dusty rose sky transitioning down to muted seafoam/cyan
    zenith: [0.34, 0.16, 0.24],
    mid: [0.42, 0.21, 0.30],
    horizon: [0.48, 0.26, 0.30],
    mist: [0.27, 0.18, 0.22],
    orangeCloud: 0.0,
    pinkCloud: 0.40,
  },
  townStreet: {
    // Photo 3: purple-violet zenith -> magenta mid -> fiery coral-orange horizon
    zenith: [0.14, 0.085, 0.21],
    mid: [0.39, 0.16, 0.29],
    horizon: [0.62, 0.25, 0.30],
    mist: [0.32, 0.16, 0.22],
    orangeCloud: 0.0,
    pinkCloud: 0.65,
  },
  downtown: {
    // Photo 4: dusty pink urban haze between skyscraper silhouettes
    zenith: [0.31, 0.16, 0.24],
    mid: [0.38, 0.19, 0.28],
    horizon: [0.45, 0.24, 0.29],
    mist: [0.28, 0.17, 0.22],
    orangeCloud: 0.0,
    pinkCloud: 0.30,
  },
  poppyField: {
    // Photo 5 (New 1): pale cool slate-blue upper sky meeting warm pink-coral horizon clouds
    zenith: [0.18, 0.27, 0.36],
    mid: [0.27, 0.33, 0.40],
    horizon: [0.36, 0.31, 0.35],
    mist: [0.34, 0.28, 0.32],
    orangeCloud: 0.0,
    pinkCloud: 1.0,
  },
  mistyCountryRoad: {
    // Photo 6 (New 2): near-B&W silver mist saturating the sky and swallowing the road
    zenith: [0.22, 0.22, 0.21],
    mid: [0.40, 0.40, 0.38],
    horizon: [0.60, 0.60, 0.58],
    mist: [0.64, 0.64, 0.62],
    orangeCloud: 0.0,
    pinkCloud: 0.0,
  },
  pylonSteppe: {
    // Photo 7 (New 3): stark near-B&W muted olive-sepia sky over desolate powerline steppe
    zenith: [0.20, 0.21, 0.16],
    mid: [0.31, 0.33, 0.25],
    horizon: [0.42, 0.44, 0.34],
    mist: [0.34, 0.36, 0.28],
    orangeCloud: 0.0,
    pinkCloud: 0.0,
  },
};

export class EnvironmentCycle {
  constructor(config) {
    this.config = config;
    this.elapsedCycleSec = 0;
    this.weatherElapsedSec = 0;
    this.currentHour = config?.dayNight?.startHour ?? 22.4;
    this.currentWetness = config?.weather?.roadWetness ?? 0.24;
    this.currentRain = 0;

    this._cZenith = new THREE.Color();
    this._cMid = new THREE.Color();
    this._cHorizon = new THREE.Color();
    this._cMist = new THREE.Color();
    this._cFog = new THREE.Color();
  }

  applyConfig(config, resetClock = false) {
    const prevStart = this.config?.dayNight?.startHour;
    this.config = config;
    const nextStart = config?.dayNight?.startHour ?? 22.4;
    if (resetClock || Math.abs((prevStart ?? nextStart) - nextStart) > 1e-4) {
      this.currentHour = nextStart;
      this.elapsedCycleSec = 0;
    }
  }

  setHour(hour) {
    this.currentHour = ((hour % 24) + 24) % 24;
  }

  update(dt, scenarioState) {
    const dn = this.config?.dayNight ?? {};
    const wt = this.config?.weather ?? {};

    // 1. Advance Day/Night clock (never sunny!)
    if (dn.cycleEnabled !== false) {
      const cycleDur = Math.max(15, dn.cycleDurationSeconds ?? 180);
      this.currentHour = (this.currentHour + (dt / cycleDur) * 24.0) % 24.0;
    } else {
      this.currentHour = ((dn.startHour ?? 22.4) % 24 + 24) % 24;
    }

    const h = this.currentHour;

    // 2. Time-of-day curves (0..1)
    // Daylight (Overcast): peaks 08:30..16:30
    const dawnIn = smoothstep(5.2, 8.2, h);
    const duskOut = 1.0 - smoothstep(16.8, 19.9, h);
    const daylightFactor = dawnIn * duskOut;

    // Dusk / Sunset peak around 18:45..19:30
    const duskUp = smoothstep(16.4, 18.6, h);
    const duskDown = 1.0 - smoothstep(19.2, 21.0, h);
    const duskFactor = duskUp * duskDown;

    // Dawn subtle rose-slate peak around 05:30..07:15
    const dawnUp = smoothstep(4.8, 6.2, h);
    const dawnDown = 1.0 - smoothstep(6.6, 8.2, h);
    const dawnFactor = dawnUp * dawnDown;

    // Night darkness factor (1.0 at night, 0.0 during overcast day)
    const nightFactor = Math.max(0, Math.min(1, 1.0 - daylightFactor * 0.96 - duskFactor * 0.48 - dawnFactor * 0.45));

    // 3. Weather simulation (Auto / Overcast / Rain — never sunny)
    this.weatherElapsedSec += dt;
    let targetRain = 0;
    const mode = wt.mode ?? 'auto';
    const rainCfg = Math.max(0, wt.rainIntensity ?? 0.72);

    if (mode === 'rain') {
      targetRain = rainCfg;
    } else if (mode === 'overcast') {
      targetRain = 0;
    } else {
      const autoPeriod = Math.max(20, wt.autoCycleSeconds ?? 95);
      const phase = (this.weatherElapsedSec % autoPeriod) / autoPeriod;
      // Rain happens smoothly from phase 0.52..0.92
      const rainStart = smoothstep(0.48, 0.58, phase);
      const rainEnd = 1.0 - smoothstep(0.86, 0.96, phase);
      targetRain = rainStart * rainEnd * rainCfg;
    }

    this.currentRain += (targetRain - this.currentRain) * Math.min(1, dt * 1.4);

    // Asphalt wetness rises quickly in rain, dries slowly when overcast
    const baseWet = wt.roadWetness ?? 0.24;
    const maxRainWet = Math.max(baseWet, wt.rainMaxWetness ?? 0.94);
    const targetWet = Math.max(baseWet, baseWet + (maxRainWet - baseWet) * Math.min(1, this.currentRain * 1.15));
    const wetRate = targetWet > this.currentWetness ? 0.55 : 0.14;
    this.currentWetness += (targetWet - this.currentWetness) * Math.min(1, dt * wetRate);

    // 4. Car headlights automatic behavior
    let headlightFactor = 0;
    const hlMode = dn.headlightsMode ?? 'auto';
    if (hlMode === 'on') {
      headlightFactor = 1.0;
    } else if (hlMode === 'off') {
      headlightFactor = 0.0;
    } else {
      const thresh = dn.headlightAutoThreshold ?? 0.35;
      const darkAuto = smoothstep(thresh - 0.12, thresh + 0.18, nightFactor + duskFactor * 0.35);
      const rainAuto = dn.headlightsInRain !== false ? smoothstep(0.18, 0.45, this.currentRain) * 0.92 : 0;
      headlightFactor = Math.max(darkAuto, rainAuto);
    }

    // Streetlamps & building windows glow up during dusk/night or heavy storm
    const streetLightFactor = Math.max(
      smoothstep(0.18, 0.65, nightFactor + duskFactor * 0.72),
      this.currentRain * 0.45
    );

    // 5. Compute Blended Sky Colors (Overcast Day / Scenario Dusk / Night / Dawn)
    const overcastGain = (dn.overcastDayBrightness ?? 1.0) * (1.0 - 0.25 * Math.min(1, this.currentRain));
    const overcastZenith = [0.16 * overcastGain, 0.21 * overcastGain, 0.23 * overcastGain];
    const overcastMid = [0.22 * overcastGain, 0.27 * overcastGain, 0.29 * overcastGain];
    const overcastHorizon = [0.30 * overcastGain, 0.35 * overcastGain, 0.36 * overcastGain];

    const nd = dn.nightDarkness ?? 1.0;
    const nightZenith = [0.007 / nd, 0.011 / nd, 0.009 / nd];
    const nightMid = [0.012 / nd, 0.018 / nd, 0.015 / nd];
    const nightHorizon = [0.022 / nd, 0.032 / nd, 0.025 / nd];

    // Blend scenario-specific twilight palette based on scenarioState.weights
    const w = scenarioState?.weights ?? { bridge: 1 };
    const duskZ = [0, 0, 0];
    const duskM = [0, 0, 0];
    const duskH = [0, 0, 0];
    const duskMist = [0, 0, 0];
    let orangeCloudBase = 0;
    let pinkCloudBase = 0;

    for (const [id, weight] of Object.entries(w)) {
      if (weight <= 0.0001) continue;
      const pal = DUSK_PALETTES[id] || DUSK_PALETTES.bridge;
      for (let k = 0; k < 3; k++) {
        duskZ[k] += pal.zenith[k] * weight;
        duskM[k] += pal.mid[k] * weight;
        duskH[k] += pal.horizon[k] * weight;
        duskMist[k] += pal.mist[k] * weight;
      }
      orangeCloudBase += (pal.orangeCloud ?? 0) * weight;
      pinkCloudBase += (pal.pinkCloud ?? 0) * weight;
    }

    const duskStr = dn.duskColorStrength ?? 1.05;
    for (let k = 0; k < 3; k++) {
      duskZ[k] *= duskStr;
      duskM[k] *= duskStr;
      duskH[k] *= duskStr;
      duskMist[k] *= duskStr;
    }

    // Dawn muted rose-slate
    const dawnZ = [0.09, 0.11, 0.15];
    const dawnM = [0.16, 0.15, 0.19];
    const dawnH = [0.28, 0.20, 0.22];

    // Weighted mix across phases
    const wNight = nightFactor;
    const wDay = daylightFactor;
    const wDusk = duskFactor;
    const wDawn = dawnFactor;
    const sumW = Math.max(0.0001, wNight + wDay + wDusk + wDawn);

    const mix3 = (n, d, dk, dw) =>
      (n * wNight + d * wDay + dk * wDusk + dw * wDawn) / sumW;

    this._cZenith.setRGB(
      mix3(nightZenith[0], overcastZenith[0], duskZ[0], dawnZ[0]),
      mix3(nightZenith[1], overcastZenith[1], duskZ[1], dawnZ[1]),
      mix3(nightZenith[2], overcastZenith[2], duskZ[2], dawnZ[2])
    );
    this._cMid.setRGB(
      mix3(nightMid[0], overcastMid[0], duskM[0], dawnM[0]),
      mix3(nightMid[1], overcastMid[1], duskM[1], dawnM[1]),
      mix3(nightMid[2], overcastMid[2], duskM[2], dawnM[2])
    );
    this._cHorizon.setRGB(
      mix3(nightHorizon[0], overcastHorizon[0], duskH[0], dawnH[0]),
      mix3(nightHorizon[1], overcastHorizon[1], duskH[1], dawnH[1]),
      mix3(nightHorizon[2], overcastHorizon[2], duskH[2], dawnH[2])
    );

    // Bridge iconic left mist bank scales strongest in bridge + night/dusk
    const bridgeMistGain = (w.bridge ?? 0) * (0.45 + 0.55 * (nightFactor + duskFactor * 0.5));
    this._cMist.setRGB(
      mix3(0.45 * bridgeMistGain + 0.08, 0.26, duskMist[0], 0.24),
      mix3(0.64 * bridgeMistGain + 0.11, 0.30, duskMist[1], 0.22),
      mix3(0.50 * bridgeMistGain + 0.09, 0.31, duskMist[2], 0.24)
    );

    const mistyW = w.mistyCountryRoad ?? 0;
    const pylonW = w.pylonSteppe ?? 0;
    const poppyW = w.poppyField ?? 0;

    const scCfg = this.config?.scenarios ?? {};
    const mistyCfg = scCfg.mistyCountryRoad ?? {};
    const pylonCfg = scCfg.pylonSteppe ?? {};
    const poppyCfg = scCfg.poppyField ?? {};

    // In Misty Country Road, dense silver-white mist swallows the horizon even at dusk/day
    if (mistyW > 0.01) {
      const mistLift = mistyW * (0.30 + 0.70 * (1.0 - nightFactor * 0.72));
      this._cHorizon.lerp(new THREE.Color(0.62, 0.62, 0.60), mistLift * 0.65);
      this._cMid.lerp(new THREE.Color(0.46, 0.46, 0.45), mistLift * 0.50);
    }

    this._cFog.copy(this._cHorizon).lerp(this._cMid, 0.35);

    const orangeCloudSetting = scCfg.treeAvenue?.duskOrangeCloud ?? 1.0;
    const orangeCloudIntensity =
      orangeCloudBase * orangeCloudSetting * smoothstep(0.15, 0.85, duskFactor + dawnFactor * 0.35);

    // Poppy intensity only scales the poppy contribution, not other pink sunsets.
    const pinkCloudSetting = poppyCfg.pinkCloudIntensity ?? 1.0;
    const pinkCloudIntensity =
      Math.max(0, pinkCloudBase + poppyW * (pinkCloudSetting - 1.0)) * smoothstep(0.10, 0.85, duskFactor + dawnFactor * 0.55 + daylightFactor * 0.25);

    const mistyGlowIntensity =
      mistyW * (mistyCfg.fogIntensity ?? 1.0) * (0.28 + 0.72 * (1.0 - nightFactor * 0.65));

    const skyStreaks = pylonW * (pylonCfg.skyStreaks ?? 1.0);

    const monochromeWeight = Math.max(
      0,
      Math.min(
        1,
        mistyW * 0.94 * (mistyCfg.monochromeStrength ?? 1.0) +
          pylonW * 0.88 * (pylonCfg.monochromeStrength ?? 1.0)
      )
    );
    const oliveTintWeight = Math.max(
      0,
      Math.min(1, pylonW * 0.85 * (pylonCfg.oliveSepiaTint ?? 1.0))
    );
    const extraGrainBoost = mistyW * 0.045 + pylonW * 0.032;
    const extraVignette = mistyW * 0.36 + pylonW * 0.34;

    const cloudCover = Math.min(1.0, (wt.cloudCover ?? 0.84) + this.currentRain * 0.14);
    const fogDensity = Math.min(
      2.5,
      (wt.fogDensity ?? 0.56) +
        this.currentRain * 0.32 +
        mistyW * 1.45 * (mistyCfg.fogIntensity ?? 1.0) +
        pylonW * 0.32
    );

    const phaseName =
      daylightFactor > 0.55
        ? 'Overcast Day'
        : duskFactor > 0.32
          ? 'Dusk'
          : dawnFactor > 0.32
            ? 'Dawn'
            : 'Night';

    const weatherName = this.currentRain > 0.18 ? 'Rain' : 'Overcast';

    const ambientStrength = 0.72 + daylightFactor * 1.95 + duskFactor * 0.85 + dawnFactor * 0.7;

    return {
      timeOfDay: h,
      phaseName,
      weatherName,
      daylightFactor,
      duskFactor,
      dawnFactor,
      nightFactor,
      headlightFactor,
      streetLightFactor,
      rainAmount: this.currentRain,
      wetness: this.currentWetness,
      windshieldRain: (wt.windshieldRain ?? 0.82) * smoothstep(0.05, 0.35, this.currentRain + Math.max(0, this.currentWetness - 0.65) * 0.2),
      cloudCover,
      fogDensity,
      ambientStrength,
      skyZenith: this._cZenith,
      skyMid: this._cMid,
      skyHorizon: this._cHorizon,
      mistColor: this._cMist,
      fogColor: this._cFog,
      orangeCloudIntensity,
      pinkCloudIntensity,
      mistyGlowIntensity,
      skyStreaks,
      monochromeWeight,
      oliveTintWeight,
      extraGrainBoost,
      extraVignette,
      bridgeWeight: w.bridge ?? 0,
      poppyWeight: poppyW,
      mistyWeight: mistyW,
      pylonWeight: pylonW,
    };
  }
}
