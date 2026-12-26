const ALL_SCENARIOS = [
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
];

export class ScenarioManager {
  constructor(config) {
    this.applyConfig(config);
  }

  applyConfig(config) {
    this.config = config;
    const sc = config?.scenarios ?? {};
    this.biomeLength = Math.max(200, sc.biomeLengthMeters ?? 780);
    this.transitionLength = Math.min(this.biomeLength * 0.45, Math.max(40, sc.transitionLengthMeters ?? 160));
    this.lockCurrent = Boolean(sc.lockCurrentScenario);
    this.initialScenario = ALL_SCENARIOS.includes(sc.initialScenario) ? sc.initialScenario : 'bridge';

    const rawSeq = Array.isArray(sc.sequence) && sc.sequence.length > 0 ? sc.sequence : ALL_SCENARIOS;
    const validSeq = rawSeq.filter((id) => ALL_SCENARIOS.includes(id));
    const baseSeq = validSeq.length > 0 ? validSeq : ALL_SCENARIOS;

    // Rotate sequence so initialScenario sits cleanly at chunk index 0 (s = 0..biomeLength)
    const idx = baseSeq.indexOf(this.initialScenario);
    if (idx >= 0) {
      this.sequence = [...baseSeq.slice(idx), ...baseSeq.slice(0, idx)];
    } else {
      this.sequence = [this.initialScenario, ...baseSeq];
    }
  }

  getScenarioIndexAt(s) {
    if (this.lockCurrent) return 0;
    const clampedS = Math.max(0, s);
    return Math.floor(clampedS / this.biomeLength);
  }

  getScenarioIdByIndex(idx) {
    const len = this.sequence.length;
    return this.sequence[((idx % len) + len) % len];
  }

  getJumpSForScenario(targetId) {
    const idx = this.sequence.indexOf(targetId);
    if (idx >= 0) {
      if (idx === 0) return 0;
      return idx * this.biomeLength + Math.max(this.transitionLength * 0.75, this.biomeLength * 0.36);
    }
    return 0;
  }

  getStateAt(s) {
    const weights = {
      bridge: 0,
      treeAvenue: 0,
      powerlineHighway: 0,
      townStreet: 0,
      downtown: 0,
      poppyField: 0,
      mistyCountryRoad: 0,
      pylonSteppe: 0,
      sunsetStreet: 0,
      urbanRail: 0,
    };

    if (this.lockCurrent || s < 0) {
      const id = this.sequence[0];
      weights[id] = 1;
      return this._finalizeState(id, id, 0, weights, s);
    }

    const idx = Math.floor(s / this.biomeLength);
    const localS = s - idx * this.biomeLength;
    const curId = this.getScenarioIdByIndex(idx);
    const nextId = this.getScenarioIdByIndex(idx + 1);
    const prevId = idx > 0 ? this.getScenarioIdByIndex(idx - 1) : curId;

    const halfT = this.transitionLength * 0.5;
    let primaryId = curId;
    let secondaryId = curId;
    let blend = 0;

    if (idx > 0 && localS < halfT && prevId !== curId) {
      const t = 0.5 + 0.5 * (localS / halfT);
      weights[prevId] = 1 - t;
      weights[curId] = t;
      primaryId = curId;
      secondaryId = prevId;
      blend = 1 - t;
    } else if (localS > this.biomeLength - halfT && nextId !== curId) {
      const t = 0.5 * ((localS - (this.biomeLength - halfT)) / halfT);
      weights[curId] = 1 - t;
      weights[nextId] = t;
      primaryId = curId;
      secondaryId = nextId;
      blend = t;
    } else {
      weights[curId] = 1;
    }

    return this._finalizeState(primaryId, secondaryId, blend, weights, s);
  }

  _finalizeState(primaryId, secondaryId, blend, weights, s) {
    const sc = this.config?.scenarios ?? {};
    const highwayWeight = weights.bridge + weights.powerlineHighway;
    const yellowDoubleWeight = weights.treeAvenue + weights.townStreet * 0.75 + weights.sunsetStreet * 0.8;
    const urbanWeight = weights.downtown + weights.townStreet * 0.25 + weights.sunsetStreet * 0.35 + weights.urbanRail;
    const ruralWeight = weights.poppyField + weights.mistyCountryRoad + weights.pylonSteppe;

    let oncomingWeight = 0;
    if (sc.treeAvenue?.allowOncomingTraffic !== false) oncomingWeight += weights.treeAvenue;
    if (sc.powerlineHighway?.allowOncomingTraffic === true) oncomingWeight += weights.powerlineHighway;
    if (sc.townStreet?.allowOncomingTraffic !== false) oncomingWeight += weights.townStreet;
    if (sc.downtown?.allowOncomingTraffic !== false) oncomingWeight += weights.downtown;
    if (sc.sunsetStreet?.allowOncomingTraffic !== false) oncomingWeight += weights.sunsetStreet;
    if (sc.urbanRail?.allowOncomingTraffic !== false) oncomingWeight += weights.urbanRail;
    if (sc.poppyField?.allowOncomingTraffic === true) oncomingWeight += weights.poppyField;

    const progress = this.lockCurrent
      ? 0
      : Math.max(0, (s - Math.floor(Math.max(0, s) / this.biomeLength) * this.biomeLength) / this.biomeLength);

    return {
      primaryId,
      secondaryId,
      blend,
      weights,
      highwayWeight,
      yellowDoubleWeight,
      urbanWeight,
      ruralWeight,
      oncomingWeight,
      progress,
    };
  }
}
