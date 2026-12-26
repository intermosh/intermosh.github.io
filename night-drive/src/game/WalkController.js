import * as THREE from 'three';
import {inDoorRange} from './DrivingDynamics.js';
import { walkIntent } from './WalkMotion.js';
import {boxPenetration} from './Collision.js';

import { easeInOutCubic, quadBezier, doorTransitionAngle } from './PlayerTransitions.js';

export class WalkController {
  constructor(spline, scenarioManager, config) {
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;

    this.mode = 'driving'; // 'driving' | 'exiting' | 'walking' | 'entering'
    this.transTime = 0;
    this.transDuration = 1.15;

    this.walkS = 0;
    this.walkLat = -1.8;
    this.walkYaw = 0;
    this.walkPitch = 0;
    this.walkVel = new THREE.Vector3();
    this.stepPhase = 0;
    this.walkShake = 0;

    this.pointerLocked = false;
    this.mouseDragging = false;
    this.targetLookYawOffset = 0;

    // Transition start/end snapshots for 100% cut-free camera continuity
    this._startWorldPos = new THREE.Vector3();
    this._startQuat = new THREE.Quaternion();
    this._enterMidQuat = new THREE.Quaternion();
    this._tmpQuatA = new THREE.Quaternion();
    this._tmpQuatB = new THREE.Quaternion();
    this._tmpPos = new THREE.Vector3();
    this._tmpP0 = new THREE.Vector3();
    this._tmpP1 = new THREE.Vector3();
    this._tmpP2 = new THREE.Vector3();
    this._basisM = new THREE.Matrix4();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._yawQ = new THREE.Quaternion();
    this._pitchQ = new THREE.Quaternion();
    this._rollQ = new THREE.Quaternion();
  }

  applyConfig(config) {
    this.config = config;
  }

  resetToDriving() {
    this.mode = 'driving';
    this.transTime = 0;
    this.walkVel.set(0, 0, 0);
    this.stepPhase = 0;
    this.walkShake = 0;
  }

  isAutoParkingCar() {
    return this.mode === 'exiting' || this.mode === 'walking' || this.mode === 'entering';
  }

  computeSeatCameraPose(carState, outPos, outQuat) {
    outPos.copy(carState.eyePos);

    this._fwd.copy(carState.lookFwd);
    this._right.crossVectors(this._fwd, carState.roadUp).normalize();
    this._up.crossVectors(this._right, this._fwd).normalize();
    this._basisM.makeBasis(this._right, this._up, this._fwd.clone().negate());
    outQuat.setFromRotationMatrix(this._basisM);

    const yawOffRad = THREE.MathUtils.degToRad(this.config?.camera?.yawOffsetDeg ?? 2.98);
    const pitchOffRad = THREE.MathUtils.degToRad(this.config?.camera?.pitchOffsetDeg ?? 0.69);

    this._yawQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOffRad);
    this._pitchQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), carState.pitch + pitchOffRad);
    this._rollQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), carState.roll);
    outQuat.multiply(this._yawQ).multiply(this._pitchQ).multiply(this._rollQ);
  }

  _computeStandPoseRelativeToCar(carState) {
    const walkEyeHeight = this.config?.physics?.walkEyeHeight ?? 1.66;
    const standS = carState.s - 0.55;
    const f = this.spline.getFrameAt(standS);
    const standLat = THREE.MathUtils.clamp(
      carState.latOffset - 1.52,
      -this.spline.roadHalfWidth + 0.55,
      this.spline.roadHalfWidth - 0.55
    );
    const standPos = f.pos
      .clone()
      .addScaledVector(f.right, standLat)
      .addScaledVector(f.up, walkEyeHeight);

    const standYaw = Math.atan2(-carState.lookFwd.x, -carState.lookFwd.z);
    return { standPos, standLat, standS, standYaw };
  }

  canEnterCar(carState, currentCamPos) {
    if (this.mode !== 'walking') return true;
    // Only board from within a short distance of the driver-side door.
    const door = this._computeStandPoseRelativeToCar(carState).standPos;
    return inDoorRange(currentCamPos,door);
  }

  toggleEnterExit(carState, currentCamPos, currentCamQuat) {
    if (!this.canEnterCar(carState, currentCamPos)) return false;
    const computeEnterMidQuat = () => {
      const { standPos } = this._computeStandPoseRelativeToCar(carState);
      const dirToDoor = standPos.clone().sub(currentCamPos);
      if (dirToDoor.lengthSq() > 4.0) {
        const approachYaw = Math.atan2(-dirToDoor.x, -dirToDoor.z);
        this._enterMidQuat.setFromEuler(new THREE.Euler(-0.04, approachYaw, 0, 'YXZ'));
      } else {
        const doorYaw = Math.atan2(-carState.lookFwd.x, -carState.lookFwd.z) + 0.35;
        this._enterMidQuat.setFromEuler(new THREE.Euler(-0.05, doorYaw, 0, 'YXZ'));
      }
    };

    if (this.mode === 'driving') {
      this._startWorldPos.copy(currentCamPos);
      this._startQuat.copy(currentCamQuat);
      this.mode = 'exiting';
      this.transTime = 0;
      this.transDuration = this.config?.physics?.doorTransitionSeconds ?? 1.15;
    } else if (this.mode === 'walking') {
      this._startWorldPos.copy(currentCamPos);
      this._startQuat.copy(currentCamQuat);
      computeEnterMidQuat();
      const baseDur = this.config?.physics?.doorTransitionSeconds ?? 1.15;
      this.transDuration = baseDur;
      this.mode = 'entering';
      this.transTime = 0;
    } else if (this.mode === 'exiting') {
      // Mid-exit reversal back into seat smoothly without cut
      this._startWorldPos.copy(currentCamPos);
      this._startQuat.copy(currentCamQuat);
      computeEnterMidQuat();
      this.mode = 'entering';
      this.transTime = 0;
      this.transDuration = 0.75;
    } else if (this.mode === 'entering') {
      // Mid-enter reversal back outside smoothly without cut
      this._startWorldPos.copy(currentCamPos);
      this._startQuat.copy(currentCamQuat);
      this.mode = 'exiting';
      this.transTime = 0;
      this.transDuration = 0.75;
    }
  }

  onMouseDelta(dx, dy) {
    if (this.mode !== 'walking') return;
    const sens = 0.0022;
    this.walkYaw -= dx * sens;
    this.walkPitch = THREE.MathUtils.clamp(this.walkPitch - dy * sens, -1.18, 1.18);
  }

  update(dt, input, carState, trafficVehicles, options = {}) {
    const walkSpeed = this.config?.physics?.walkSpeedMps ?? 4.8;
    const walkEyeHeight = this.config?.physics?.walkEyeHeight ?? 1.66;

    const seatPos = new THREE.Vector3();
    const seatQuat = new THREE.Quaternion();
    this.computeSeatCameraPose(carState, seatPos, seatQuat);

    // 1) DRIVING MODE
    if (this.mode === 'driving') {
      return {
        mode: 'driving',
        camPos: seatPos,
        camQuat: seatQuat,
        viewS: carState.s,
        cockpitOpacity: 1.0,
        carMeshVisible: false,
        doorOpenRad: 0.0,
        windshieldRainFactor: 1.0,
        carDistMeters: 0.0,
      };
    }

    // 2) EXITING CAR (continuous seamless Bezier + quaternion arc from driver seat to standing outside)
    if (this.mode === 'exiting') {
      this.transTime += dt;
      const rawT = THREE.MathUtils.clamp(this.transTime / this.transDuration, 0, 1);
      const u = easeInOutCubic(rawT);

      const { standPos, standLat, standS, standYaw } = this._computeStandPoseRelativeToCar(carState);

      // Door-opening pivot checkpoint just outside the open driver door
      const doorThresholdPos = carState.eyePos
        .clone()
        .addScaledVector(carState.carRight, -0.82)
        .addScaledVector(carState.roadUp, -0.05)
        .addScaledVector(carState.lookFwd, -0.28);

      // Smoothly move from driver seat -> open doorway -> standing beside door (tracks braking car smoothly)
      quadBezier(seatPos, doorThresholdPos, standPos, u, this._tmpPos);

      // Look slightly left toward doorway mid-swing, then naturally forward/along the road as you step out
      const qStand = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, standYaw, 0, 'YXZ'));
      const qDoorLook = new THREE.Quaternion()
        .setFromEuler(new THREE.Euler(-0.04, standYaw + 0.42, 0.015, 'YXZ'));

      if (u < 0.48) {
        const tA = easeInOutCubic(u / 0.48);
        this._tmpQuatA.copy(seatQuat).slerp(qDoorLook, tA);
      } else {
        const tB = easeInOutCubic((u - 0.48) / 0.52);
        this._tmpQuatA.copy(qDoorLook).slerp(qStand, tB);
      }

      // Door swings open smoothly as you step out, then closes gently once standing outside
      const doorOpenRad = doorTransitionAngle('exiting', rawT);

      const cockpitOpacity = 1.0 - THREE.MathUtils.smoothstep(rawT, 0.14, 0.42);
      const carMeshVisible = rawT >= 0.36;
      const windshieldRainFactor = 1.0 - THREE.MathUtils.smoothstep(rawT, 0.12, 0.36);

      if (rawT >= 1.0) {
        this.mode = 'walking';
        this.walkS = standS;
        this.walkLat = standLat;
        this.walkYaw = standYaw;
        this.walkPitch = 0;
        this.walkVel.set(0, 0, 0);
        this.stepPhase = 0;
      }

      return {
        mode: 'exiting',
        camPos: this._tmpPos.clone(),
        camQuat: this._tmpQuatA.clone(),
        viewS: THREE.MathUtils.lerp(carState.s, standS, u),
        cockpitOpacity,
        carMeshVisible,
        doorOpenRad,
        windshieldRainFactor,
        carDistMeters: this._tmpPos.distanceTo(carState.eyePos),
      };
    }

    // 3) ENTERING CAR (continuous transition from the nearby driver door)
    if (this.mode === 'entering') {
      this.transTime += dt;
      const rawT = THREE.MathUtils.clamp(this.transTime / this.transDuration, 0, 1);
      const u = easeInOutCubic(rawT);

      const { standPos } = this._computeStandPoseRelativeToCar(carState);
      const doorThresholdPos = carState.eyePos
        .clone()
        .addScaledVector(carState.carRight, -0.82)
        .addScaledVector(carState.roadUp, -0.05)
        .addScaledVector(carState.lookFwd, -0.28);

      // Phase 1 (0..0.52): walk/glide cleanly to beside the open driver door
      // Phase 2 (0.52..1.0): slide through doorway into seat looking out windshield
      if (u < 0.52) {
        const t1 = easeInOutCubic(u / 0.52);
        this._tmpPos.lerpVectors(this._startWorldPos, standPos, t1);
        this._tmpQuatA.copy(this._startQuat).slerp(this._enterMidQuat, t1);
      } else {
        const t2 = easeInOutCubic((u - 0.52) / 0.48);
        quadBezier(standPos, doorThresholdPos, seatPos, t2, this._tmpPos);
        const qDoorLook = new THREE.Quaternion()
          .setFromEuler(new THREE.Euler(-0.05, Math.atan2(-carState.lookFwd.x, -carState.lookFwd.z) + 0.35, 0, 'YXZ'));
        if (t2 < 0.42) {
          this._tmpQuatA.copy(this._enterMidQuat).slerp(qDoorLook, t2 / 0.42);
        } else {
          this._tmpQuatA.copy(qDoorLook).slerp(seatQuat, (t2 - 0.42) / 0.58);
        }
      }

      const doorOpenRad = doorTransitionAngle('entering', rawT);

      const cockpitOpacity = THREE.MathUtils.smoothstep(rawT, 0.56, 0.86);
      const carMeshVisible = rawT < 0.68;
      const windshieldRainFactor = THREE.MathUtils.smoothstep(rawT, 0.64, 0.92);

      const frame = this.spline.getFrameAt(carState.s);
      const approxViewS = carState.s + this._tmpPos.clone().sub(frame.pos).dot(frame.fwd);

      if (rawT >= 1.0) {
        this.mode = 'driving';
      }

      return {
        mode: 'entering',
        camPos: this._tmpPos.clone(),
        camQuat: this._tmpQuatA.clone(),
        viewS: approxViewS,
        cockpitOpacity,
        carMeshVisible,
        doorOpenRad,
        windshieldRainFactor,
        carDistMeters: this._tmpPos.distanceTo(carState.eyePos),
        walkFootPos: new THREE.Vector3(this._tmpPos.x, carState.carGroundPos.y, this._tmpPos.z),
        walkMoveDir: { x: 0, z: 0 },
        inMeadow: false,
      };
    }

    // 4) WALKING MODE (first-person exploration with WASD + optional mouse look)
    const clampedDt = Math.min(dt, 0.05);
    const hasFreeLook = this.pointerLocked || this.mouseDragging;

    const intent = walkIntent(this.walkYaw, input, hasFreeLook, clampedDt, 1.95);
    this.walkYaw = intent.yaw;
    const wishDir = new THREE.Vector3(intent.x, 0, intent.z);

    const targetVel = wishDir.multiplyScalar(walkSpeed);
    const accelRate = wishDir.lengthSq() > 0 ? 11.0 : 13.0;
    this.walkVel.lerp(targetVel, Math.min(1, accelRate * clampedDt));

    const frame = this.spline.getFrameAt(this.walkS);
    const previousS = this.walkS, previousLat = this.walkLat;
    const previousPos = frame.pos.clone().addScaledVector(frame.right, previousLat);
    const ds = this.walkVel.dot(frame.fwd) * clampedDt;
    const dLat = this.walkVel.dot(frame.right) * clampedDt;

    this.walkS += ds;
    this.walkLat += dLat;

    // Allow exploring deep into the walkable Poppy Field & open countryside; keep safe bounds on bridge/city
    const st = this.scenarioManager.getStateAt(this.walkS);
    const onBridge = st.weights.bridge > 0.45;
    const hw = this.spline.roadHalfWidth;
    const poppyW = st.weights.poppyField ?? 0;
    const ruralExtra = (st.weights.mistyCountryRoad ?? 0) * 12.0 + (st.weights.pylonSteppe ?? 0) * 16.0;
    const poppyExtra = poppyW > 0.2 ? (this.config?.scenarios?.poppyField?.walkFieldDepth ?? 34.0) * Math.min(1, poppyW * 1.4) : 0;
    const maxWalkLat = onBridge ? hw - 0.55 : hw + Math.max(3.2, ruralExtra, poppyExtra);
    this.walkLat = THREE.MathUtils.clamp(this.walkLat, -maxWalkLat, maxWalkLat);

    // Use the same world-space vehicle broad phase as free walking in 2D.
    // Resolve each road-relative axis independently to slide along a car.
    if (options.trafficWorld && clampedDt > 0) {
      const toWorld = (s, lat) => {
        const f = this.spline.getFrameAt(s);
        return f.pos.clone().addScaledVector(f.right, lat);
      };
      const desiredS = this.walkS, desiredLat = this.walkLat;
      const blocked = (from, s, lat) => {
        const to=toWorld(s,lat);
        return options.trafficWorld.blocksMotion(from.x,from.z,to.x,to.z,.35,from.y);
      };
      if (blocked(previousPos, desiredS, desiredLat)) {
        this.walkS = previousS; this.walkLat = previousLat;
        if (!blocked(previousPos, desiredS, previousLat)) this.walkS = desiredS;
        const middle = toWorld(this.walkS,this.walkLat);
        if (!blocked(middle, this.walkS, desiredLat)) this.walkLat = desiredLat;
      }
    }

    // Soft collision box against parked player car (offset +0.26m right from carState.latOffset)
    const carCenterLat = carState.latOffset + 0.26;
    const dsCar = this.walkS - carState.s;
    const dlCar = this.walkLat - carCenterLat;
    const halfLen = 2.45;
    const halfWid = 1.18;
    if (boxPenetration(this.walkLat,this.walkS,{x:carCenterLat,z:carState.s,halfWidth:halfWid,halfLength:halfLen}) > 0) {
      const penS = halfLen - Math.abs(dsCar);
      const penL = halfWid - Math.abs(dlCar);
      if (penL < penS) {
        this.walkLat = carCenterLat + Math.sign(dlCar || -1) * halfWid;
      } else {
        this.walkS = carState.s + Math.sign(dsCar || -1) * halfLen;
      }
    }

    // Gentle brush-back if traffic passes right on top of pedestrian
    for (const v of trafficVehicles) {
      const tds = this.walkS - v.s;
      const tdl = this.walkLat - v.laneOffset;
      if (boxPenetration(this.walkLat,this.walkS,{x:v.laneOffset,z:v.s,halfWidth:1.25,halfLength:2.55}) > 0) {
        this.walkLat += (tdl >= 0 ? 1 : -1) * 0.45;
        this.walkShake = Math.max(this.walkShake, 0.025);
      }
    }
    this.walkShake *= Math.exp(-9.0 * clampedDt);

    const speedMag = this.walkVel.length();
    if (speedMag > 0.2) {
      this.stepPhase += clampedDt * (2.6 + speedMag * 1.15);
    }

    const curFrame = this.spline.getFrameAt(this.walkS);
    const bobStrength = Math.min(1, speedMag / Math.max(0.5, walkSpeed));
    const bobY = Math.sin(this.stepPhase * 2.0) * 0.026 * bobStrength;
    const bobX = Math.cos(this.stepPhase) * 0.016 * bobStrength;

    const footPos = curFrame.pos
      .clone()
      .addScaledVector(curFrame.right, this.walkLat + bobX);

    const camPos = footPos
      .clone()
      .addScaledVector(curFrame.up, walkEyeHeight + bobY + (Math.random() - 0.5) * this.walkShake);

    const rollTilt = !hasFreeLook ? ((input.a ? 1 : 0) - (input.d ? 1 : 0)) * 0.012 : 0;
    const camQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(this.walkPitch, this.walkYaw, rollTilt, 'YXZ')
    );

    const walkMoveDir =
      speedMag > 0.15
        ? { x: this.walkVel.x / speedMag, z: this.walkVel.z / speedMag }
        : { x: 0, z: 0 };

    return {
      mode: 'walking',
      camPos,
      camQuat,
      viewS: this.walkS,
      cockpitOpacity: 0.0,
      carMeshVisible: true,
      doorOpenRad: 0.0,
      windshieldRainFactor: 0.0,
      carDistMeters: camPos.distanceTo(carState.eyePos),
      walkFootPos: footPos,
      walkMoveDir,
      inMeadow: Math.abs(this.walkLat) > hw + 0.3 && poppyW > 0.2,
    };
  }
}
