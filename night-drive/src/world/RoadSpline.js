import * as THREE from 'three';

/**
 * Endless procedural highway spline coordinated with ScenarioManager.
 */
export class RoadSpline {
  constructor(config, scenarioManager = null) {
    this.step = 2.0;
    this.minS = -400;
    this.samples = [];
    this.baseS = this.minS;
    this.checkpoints = new Map();
    this.historicalWindows = new Map();
    this.initialThroughS = this.minS;
    this.laneWidth = 3.6;
    this.numLanes = 4;
    this.roadHalfWidth = 8.4;

    this.scenarioManager = scenarioManager;
    this.curveIntensity = config?.world?.curveIntensity ?? 1.0;
    this.elevationIntensity = config?.world?.elevationIntensity ?? 1.0;

    this._integrateUpTo(7200);
  }

  applyConfig(config, scenarioManager = null) {
    if (scenarioManager) this.scenarioManager = scenarioManager;
    const nextCurve = config?.world?.curveIntensity ?? 1.0;
    const nextElev = config?.world?.elevationIntensity ?? 1.0;
    const changed =
      Math.abs(nextCurve - this.curveIntensity) > 1e-4 ||
      Math.abs(nextElev - this.elevationIntensity) > 1e-4;
    this.curveIntensity = nextCurve;
    this.elevationIntensity = nextElev;
    if (changed) {
      this.rebuild();
    }
    return changed;
  }

  rebuild() {
    const targetMax = this.samples.length ? this.samples[this.samples.length - 1].s : 7200;
    this.samples = [];
    this.baseS = this.minS;
    this.checkpoints.clear();
    this.historicalWindows.clear();
    // Rebuild used the initial integration rule all the way to targetMax.
    // Do it in bounded batches, with the same rule retained in checkpoints.
    this._integrateUpTo(Math.min(targetMax,7200));
    this.initialThroughS=targetMax;
    let lastS=this.samples[this.samples.length-1].s;
    while(lastS<targetMax) {
      this._integrateUpTo(Math.min(targetMax,lastS+8192));
      lastS=this.samples[this.samples.length-1].s;
      this.trimBehind(targetMax-3400);
    }
  }

  _scenarioWeightsAt(s) {
    if (!this.scenarioManager) {
      return {
        bridge: 1,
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
    }
    return this.scenarioManager.getStateAt(s).weights;
  }

  _curvatureAt(s) {
    if (s < 240) return 0;
    const w = this._scenarioWeightsAt(s);

    // Bridge & Downtown want straighter canyons; TownStreet gently sweeps around ~280..720m
    // Countryside scenarios (poppyField, mistyCountryRoad, pylonSteppe) use wide calm bends
    const straightness =
      w.bridge * 0.15 +
      w.downtown * 0.25 +
      w.townStreet * 1.15 +
      w.treeAvenue * 0.45 +
      w.powerlineHighway * 1.0 +
      (w.poppyField ?? 0) * 0.35 +
      (w.mistyCountryRoad ?? 0) * 0.45 +
      (w.pylonSteppe ?? 0) * 0.22 +
      (w.sunsetStreet ?? 0) * 0.55 +
      (w.urbanRail ?? 0) * 0.25;

    const ramp = THREE.MathUtils.smoothstep(s, 240, 480);
    const k1 = Math.sin((s - 240) * 0.0021) * 0.00095;
    const k2 = Math.sin((s - 240) * 0.0053 + 1.1) * 0.00045;
    const k3 = Math.cos((s - 240) * 0.0011 - 0.5) * 0.00038;
    // Gentle deterministic bend during townStreet so upcoming downtown skyline reveals on arrival
    const bLen = this.scenarioManager?.biomeLength ?? 780;
    const townBend = w.townStreet * 0.00145 * Math.sin(THREE.MathUtils.clamp((s % bLen) / bLen, 0, 1) * Math.PI);
    return ramp * (straightness * (k1 + k2 + k3) + townBend) * this.curveIntensity;
  }

  _gradeAt(s) {
    const w = this._scenarioWeightsAt(s);
    const base = 0.003 * Math.cos(s * 0.005);

    if (s < 280 && w.bridge > 0.5) {
      return base * this.elevationIntensity;
    }

    // Photo 1 Tree Avenue features a gentle long hill crest ahead
    const hillWave = Math.sin(s * 0.0082) * 0.028 * w.treeAvenue;
    // Open flat countryside plains stay calm and gently rolling
    const ruralFlatten = 1.0 - ((w.poppyField ?? 0) * 0.65 + (w.pylonSteppe ?? 0) * 0.8 + (w.mistyCountryRoad ?? 0) * 0.72);
    const roll = (Math.sin(s * 0.0034) * 0.018 + Math.cos(s * 0.0072 + 0.7) * 0.007) * (1 - w.downtown * 0.75) * Math.max(0.15, ruralFlatten);

    const ramp = THREE.MathUtils.smoothstep(s, 180, 420);
    return ((1 - ramp) * base + ramp * (roll + hillWave)) * this.elevationIntensity;
  }

  getBridgeSpansInRange(sMin, sMax) {
    const spans = [];
    if (!this.scenarioManager) {
      spans.push({
        id: 'hero-0',
        sStart: -220,
        sEnd: 340,
        sMid: 60,
        halfSpan: 280,
        towerHeight: 56.0,
        midHeight: 3.1,
        hasStartTower: true,
        hasEndTower: true,
      });
      return spans;
    }

    const len = this.scenarioManager.biomeLength;
    const seq = this.scenarioManager.sequence;

    if (this.scenarioManager.lockCurrent) {
      if (seq[0] === 'bridge') {
        const startCycle = Math.floor((sMin - (-220)) / 560);
        const endCycle = Math.ceil((sMax - (-220)) / 560);
        for (let i = startCycle; i <= endCycle; i++) {
          const sStart = -220 + i * 560;
          const sEnd = sStart + 560;
          spans.push({
            id: `locked-bridge-${i}`,
            sStart,
            sEnd,
            sMid: (sStart + sEnd) * 0.5,
            halfSpan: 280,
            towerHeight: 56.0,
            midHeight: 3.1,
            hasStartTower: i === 0,
            hasEndTower: true,
          });
        }
      }
      return spans.filter((sp) => sp.sEnd >= sMin - 50 && sp.sStart <= sMax + 50);
    }

    const startIdx = Math.max(0, Math.floor((sMin - 240) / len));
    const endIdx = Math.max(0, Math.ceil((sMax + 240) / len));

    for (let idx = startIdx; idx <= endIdx; idx++) {
      if (this.scenarioManager.getScenarioIdByIndex(idx) !== 'bridge') continue;

      if (idx === 0) {
        // Exact iconic Hero Span framing at initial spawn s=0
        spans.push({
          id: 'bridge-0-a',
          sStart: -220,
          sEnd: 340,
          sMid: 60,
          halfSpan: 280,
          towerHeight: 56.0,
          midHeight: 3.1,
          hasStartTower: true,
          hasEndTower: true,
        });
        if (len > 360) {
          const sEndB = Math.max(460, len - 40);
          spans.push({
            id: 'bridge-0-b',
            sStart: 340,
            sEnd: sEndB,
            sMid: (340 + sEndB) * 0.5,
            halfSpan: (sEndB - 340) * 0.5,
            towerHeight: 52.0,
            midHeight: 3.3,
            hasStartTower: false,
            hasEndTower: true,
          });
        }
      } else {
        const bStart = idx * len + 40;
        const bEnd = (idx + 1) * len - 40;
        const half = (bEnd - bStart) * 0.5;
        const bMid = bStart + half;
        spans.push({
          id: `bridge-${idx}-a`,
          sStart: bStart,
          sEnd: bMid,
          sMid: (bStart + bMid) * 0.5,
          halfSpan: half * 0.5,
          towerHeight: 50.0,
          midHeight: 3.4,
          hasStartTower: true,
          hasEndTower: true,
        });
        spans.push({
          id: `bridge-${idx}-b`,
          sStart: bMid,
          sEnd: bEnd,
          sMid: (bMid + bEnd) * 0.5,
          halfSpan: half * 0.5,
          towerHeight: 50.0,
          midHeight: 3.4,
          hasStartTower: false,
          hasEndTower: true,
        });
      }
    }

    return spans.filter((sp) => sp.sEnd >= sMin - 50 && sp.sStart <= sMax + 50);
  }

  _integrateUpTo(targetS) {
    if (this.samples.length === 0) {
      let x = 0;
      let y = 0;
      let z = -this.minS;
      let yaw = 0;
      const totalSteps = Math.ceil((targetS - this.minS) / this.step);
      for (let i = 0; i <= totalSteps; i++) {
        const s = this.minS + i * this.step;
        const k = this._curvatureAt(s);
        const grade = this._gradeAt(s);
        const fwd = new THREE.Vector3(-Math.sin(yaw), grade, -Math.cos(yaw)).normalize();
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
        const w = this._scenarioWeightsAt(s);

        this.samples.push({
          s,
          pos: new THREE.Vector3(x, y, z),
          fwd,
          right,
          up,
          yaw,
          curvature: k,
          grade,
          isBridge: w.bridge,
        });

        const yawMid = yaw + k * (this.step * 0.5);
        const gradeMid = this._gradeAt(s + this.step * 0.5);
        const cosG = 1.0 / Math.sqrt(1 + gradeMid * gradeMid);
        x += -Math.sin(yawMid) * this.step * cosG;
        z += -Math.cos(yawMid) * this.step * cosG;
        y += gradeMid * this.step * cosG;
        yaw += k * this.step;
      }
      const idx0 = Math.round((0 - this.minS) / this.step);
      const yOffset = this.samples[idx0].pos.y;
      for (const samp of this.samples) {
        samp.pos.y -= yOffset;
      }
      this.baseS = this.minS;
      this.initialThroughS = this.samples[this.samples.length-1].s;
      for(let i=0;i<this.samples.length;i+=256) this.checkpoints.set(this.samples[i].s,this.samples[i]);
      return;
    }

    let last = this.samples[this.samples.length - 1];
    while (last.s < targetS) {
      const s = last.s + this.step;
      const kPrev = last.curvature;
      const yawMid = last.yaw + kPrev * (this.step * 0.5);
      const gradeMid = this._gradeAt(last.s + this.step * 0.5);
      const cosG = 1.0 / Math.sqrt(1 + gradeMid * gradeMid);

      const x = last.pos.x - Math.sin(yawMid) * this.step * cosG;
      const z = last.pos.z - Math.cos(yawMid) * this.step * cosG;
      const y = last.pos.y + gradeMid * this.step * cosG;
      // The original initial integration and later extension used slightly
      // different Euler samples. Preserve both so older routes do not move.
      const yaw = last.yaw + (s <= this.initialThroughS ? kPrev : this._curvatureAt(s)) * this.step;

      const k = this._curvatureAt(s);
      const grade = this._gradeAt(s);
      const fwd = new THREE.Vector3(-Math.sin(yaw), grade, -Math.cos(yaw)).normalize();
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
      const w = this._scenarioWeightsAt(s);

      last = {
        s,
        pos: new THREE.Vector3(x, y, z),
        fwd,
        right,
        up,
        yaw,
        curvature: k,
        grade,
        isBridge: w.bridge,
      };
      this.samples.push(last);
      if(Math.round((s-this.minS)/this.step)%256===0 && !this.checkpoints.has(s)) this.checkpoints.set(s,last);
    }
  }

  // Keep a rolling dense window; sparse anchors allow exact reconstruction of
  // earlier segments when loading an old save or jumping back in Studio.
  trimBehind(s) {
    if(s-this.baseS<6500)return;
    const count=Math.max(0,Math.min(this.samples.length-2,Math.floor((s-4000-this.baseS)/this.step)));
    if(count>0) {this.samples=this.samples.slice(count);this.baseS=this.samples[0].s;}
  }

  ensureAhead(s) {
    if(s<this.baseS) {
      let checkpoint=null;
      for(const [at,sample] of this.checkpoints) if(at<=s && (!checkpoint || at>checkpoint.s)) checkpoint=sample;
      checkpoint ??= this.checkpoints.get(this.minS);
      this.samples=[checkpoint];
      this.baseS=checkpoint.s;
    }
    const needed = s + 2400;
    let lastS = this.samples[this.samples.length - 1].s;
    if (needed > lastS) {
      // A distant saved position must not materialize the entire route at once.
      const target = needed + 1000;
      while (lastS < target) {
        this._integrateUpTo(Math.min(target,lastS+8192));
        lastS=this.samples[this.samples.length-1].s;
        this.trimBehind(s);
      }
    }
  }

  _historyAt(s) {
    const interval=this.step*256;
    const anchorS=this.minS+Math.floor((s-this.minS)/interval)*interval;
    if(this.historicalWindows.has(anchorS)) {
      const cached=this.historicalWindows.get(anchorS);
      this.historicalWindows.delete(anchorS);this.historicalWindows.set(anchorS,cached);
      return cached;
    }
    const anchor=this.checkpoints.get(anchorS);
    if(!anchor) throw new Error(`Falta un checkpoint del recorrido: ${anchorS}`);
    const current=this.samples,base=this.baseS;
    try {
      this.samples=[anchor];this.baseS=anchorS;
      this._integrateUpTo(anchorS+interval+this.step);
      const cached={baseS:anchorS,samples:this.samples};
      this.historicalWindows.set(anchorS,cached);
      if(this.historicalWindows.size>32) this.historicalWindows.delete(this.historicalWindows.keys().next().value);
      return cached;
    } finally { this.samples=current;this.baseS=base; }
  }

  getFrameAt(s) {
    const clampedS = Math.max(this.minS, s);
    let values,base;
    if(clampedS < this.baseS) {
      const history=this._historyAt(clampedS);values=history.samples;base=history.baseS;
    } else {
      this.ensureAhead(clampedS);values=this.samples;base=this.baseS;
    }
    const fIdx = (clampedS - base) / this.step;
    const i0 = Math.min(values.length - 2, Math.max(0, Math.floor(fIdx)));
    const i1 = i0 + 1;
    const t = fIdx - i0;
    const a = values[i0];
    const b = values[i1];

    return {
      s: clampedS,
      pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, t),
      fwd: new THREE.Vector3().lerpVectors(a.fwd, b.fwd, t).normalize(),
      right: new THREE.Vector3().lerpVectors(a.right, b.right, t).normalize(),
      up: new THREE.Vector3().lerpVectors(a.up, b.up, t).normalize(),
      yaw: a.yaw + (b.yaw - a.yaw) * t,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
      grade: a.grade + (b.grade - a.grade) * t,
      isBridge: a.isBridge + (b.isBridge - a.isBridge) * t,
    };
  }

  getLaneOffset(laneIdx) {
    return (laneIdx - 1.5) * this.laneWidth;
  }
}
