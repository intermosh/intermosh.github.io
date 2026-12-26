import * as THREE from 'three';
import {advancePowertrain,advanceSteering,steeringYawRate} from './DrivingDynamics.js';
import {boxPenetration, vehicleSweepBlocked} from './Collision.js';

const MPH_TO_MPS = 0.44704;
const MPS_TO_MPH = 1 / MPH_TO_MPS;

export class CarPhysics {
  constructor(spline, config) {
    this.spline = spline;
    this.config = config;
    this.resetToSpawn(config, 0, -1.8);
  }

  resetToSpawn(config, spawnS = 0, latOffset = -1.8) {
    this.config = config || this.config;
    const p = this.config?.physics ?? {};
    this.s = spawnS;
    this.latOffset = latOffset;
    this.headingOffset = 0.0;
    this.speedMps = (p.initialSpeedMph ?? 76) * MPH_TO_MPS;
    this.steerNorm = 0.0;
    this.steerAngleVisual = 0.0;
    this.pitch = 0.0;
    this.roll = 0.0;
    this.shake = 0.0;
    this.rpm = 2400;
    this.reversing = false;
  }

  applyConfig(config) {
    this.config = config;
  }

  update(dt, input, trafficVehicles, options = {}) {
    const p = this.config?.physics ?? {};
    const c = this.config?.camera ?? {};

    const clampedDt = Math.min(dt, 0.05);
    const maxHeading = THREE.MathUtils.degToRad(p.maxHeadingAngleDeg ?? 13.8);
    const wheelLockRad = THREE.MathUtils.degToRad(p.wheelMaxTurnDeg ?? 62);
    const pitchStr = p.suspensionPitchStrength ?? 1.0;
    const rollStr = p.suspensionRollStrength ?? 1.0;
    const bobStr = p.roadBobIntensity ?? 1.0;
    const impactShake = p.collisionShake ?? 1.0;
    const eyeHeight = c.eyeHeight ?? 1.24;

    const autoPark = Boolean(options.autoPark);
    const power=advancePowertrain(this.speedMps,input,clampedDt,this.config,autoPark);
    this.speedMps=power.speed;
    const longAccel=power.accel,isBraking=power.isBraking,throttle=power.throttle;
    this.reversing = this.speedMps < -0.25;
    const steerInput = !autoPark ? (input.a ? 1 : 0) - (input.d ? 1 : 0) : 0;
    this.steerNorm=advanceSteering(this.steerNorm,input,clampedDt,this.config,autoPark);
    const yawRate=steeringYawRate(this.steerNorm,this.speedMps);

    this.headingOffset = THREE.MathUtils.clamp(
      this.headingOffset + yawRate * clampedDt,
      -maxHeading,
      maxHeading
    );
    if (steerInput === 0 && Math.abs(this.speedMps) > 1.0) {
      this.headingOffset *= Math.exp(-1.15 * clampedDt);
    }

    this.steerAngleVisual = this.steerNorm * wheelLockRad;

    const frame = this.spline.getFrameAt(this.s);
    const previousS = this.s, previousLat = this.latOffset;
    const previousPos = frame.pos.clone().addScaledVector(frame.right, previousLat);
    const forwardVel = this.speedMps * Math.cos(this.headingOffset);
    const lateralVel = -this.speedMps * Math.sin(this.headingOffset);

    this.s += forwardVel * clampedDt;
    this.latOffset += lateralVel * clampedDt;

    const maxLat = this.spline.roadHalfWidth - 1.15;
    if (this.latOffset < -maxLat) {
      this.latOffset = -maxLat;
      this.headingOffset = Math.min(0, this.headingOffset * 0.25);
      this.speedMps *= 0.96;
      this.shake = Math.max(this.shake, 0.014 * impactShake);
    } else if (this.latOffset > maxLat) {
      this.latOffset = maxLat;
      this.headingOffset = Math.max(0, this.headingOffset * 0.25);
      this.speedMps *= 0.96;
      this.shake = Math.max(this.shake, 0.014 * impactShake);
    }

    // Broad-phase and oriented footprint are shared with fixed/sandbox. The
    // spline remains the route adapter; stored longitudinal coordinates stay
    // unchanged and existing overlap-resolution remains below.
    if (options.trafficWorld && clampedDt > 0) {
      const nextFrame = this.spline.getFrameAt(this.s);
      const nextPos = nextFrame.pos.clone().addScaledVector(nextFrame.right, this.latOffset);
      const forward = nextFrame.fwd.clone().multiplyScalar(Math.cos(this.headingOffset))
        .addScaledVector(nextFrame.right, -Math.sin(this.headingOffset)).normalize();
      if (vehicleSweepBlocked(previousPos.x, previousPos.z, nextPos.x, nextPos.z,
          forward.x, forward.z, (x0,z0,x1,z1,r)=>options.trafficWorld.blocksMotion(x0,z0,x1,z1,r,previousPos.y))) {
        this.s = previousS;
        this.latOffset = previousLat;
        this.speedMps = 0;
        this.shake = Math.max(this.shake, 0.028 * impactShake);
      }
    }

    for (const v of trafficVehicles) {
      const ds = v.s - this.s;
      const dl = v.laneOffset - this.latOffset;
      if (boxPenetration(this.latOffset, this.s, {x:v.laneOffset,z:v.s,halfWidth:1.85,halfLength:4.4}) > 0) {
        if (Math.abs(ds) > Math.abs(dl) * 1.8) {
          if (ds > 0) {
            this.s = v.s - 4.45;
            this.speedMps = Math.min(this.speedMps, v.dir > 0 ? v.speedMps * 0.72 : 10.0);
          } else {
            this.s = v.s + 4.45;
            this.speedMps = Math.max(this.speedMps, v.speedMps * 1.15);
          }
        } else {
          this.latOffset += dl > 0 ? -0.32 : 0.32;
          this.speedMps *= 0.92;
        }
        this.shake = Math.max(this.shake, 0.028 * impactShake);
      }
    }

    const latAccel = this.speedMps * (yawRate + frame.curvature * this.speedMps);
    const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0022 * pitchStr, -0.025, 0.025);
    const targetRoll = THREE.MathUtils.clamp(latAccel * 0.0038 * rollStr, -0.03, 0.03);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, 8.0 * clampedDt);
    this.roll += (targetRoll - this.roll) * Math.min(1, 7.5 * clampedDt);
    this.shake *= Math.exp(-8.0 * clampedDt);

    const speedMph = Math.abs(this.speedMps) * MPS_TO_MPH;
    const gearSpeed = (speedMph % 28) / 28;
    this.rpm = 1200 + speedMph * 24 + gearSpeed * 1200 + (throttle ? 600 : 0);

    const curFrame = this.spline.getFrameAt(this.s);
    const carGroundPos = curFrame.pos
      .clone()
      .addScaledVector(curFrame.right, this.latOffset);

    const eyePos = carGroundPos
      .clone()
      .addScaledVector(curFrame.up, eyeHeight);

    const bob =
      Math.sin(this.s * 0.35) * 0.005 * Math.min(1, speedMph / 45) * bobStr;
    eyePos.addScaledVector(curFrame.up, bob + (Math.random() - 0.5) * this.shake);

    const cosH = Math.cos(this.headingOffset);
    const sinH = Math.sin(this.headingOffset);
    const lookFwd = curFrame.fwd
      .clone()
      .multiplyScalar(cosH)
      .addScaledVector(curFrame.right, -sinH)
      .normalize();
    const carRight = new THREE.Vector3().crossVectors(lookFwd, curFrame.up).normalize();

    return {
      s: this.s,
      latOffset: this.latOffset,
      headingOffset: this.headingOffset,
      speedMps: this.speedMps,
      speedMph,
      rpm: this.rpm,
      reversing: this.reversing,
      isBraking,
      steerNorm: this.steerNorm,
      steerAngleVisual: this.steerAngleVisual,
      laneCenterError: ((this.latOffset + 1.8) / 3.6),
      pitch: this.pitch,
      roll: this.roll,
      carGroundPos,
      carRight,
      eyePos,
      lookFwd,
      roadUp: curFrame.up,
      roadRight: curFrame.right,
    };
  }
}
