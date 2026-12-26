import * as THREE from 'three';

export class PlayerSidearm {
  constructor(cockpitScene, worldScene) {
    this.cockpitScene = cockpitScene;
    this.worldScene = worldScene;
    this.drawn = false;
    this.adsBlend = 0;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.muzzleTimer = 0;
    this.fireCooldown = 0;

    this.root = new THREE.Group();
    this.root.visible = false;
    this.cockpitScene.add(this.root);

    this.amb = new THREE.AmbientLight(0x708074, 1.0);
    this.dir = new THREE.DirectionalLight(0xd8e2d8, 1.35);
    this.dir.position.set(0.4, 1.1, 0.7);
    this.root.add(this.amb, this.dir);

    this.worldMuzzleLight = new THREE.PointLight(0xffcb80, 0, 18, 1.8);
    this.worldScene.add(this.worldMuzzleLight);

    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this._buildPistolAndHand();
  }

  _buildPistolAndHand() {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1b1e1a, roughness: 0.52, metalness: 0.68 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x3b4039, roughness: 0.45, metalness: 0.72 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x261e17, roughness: 0.85, metalness: 0.08 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0b, roughness: 0.9, metalness: 0.05 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 0.82, metalness: 0.04 });

    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.034, 0.21), darkMetal);
    slide.position.set(0, 0.018, -0.02);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.02, 0.16), steel);
    frame.position.set(0, -0.005, 0);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.105, 0.042), gripMat);
    grip.position.set(0, -0.062, 0.055);
    grip.rotation.x = 0.22;

    const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.01), darkMetal);
    rearL.position.set(-0.007, 0.04, 0.072);
    const rearR = rearL.clone();
    rearR.position.x = 0.007;
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.008), steel);
    frontPost.position.set(0, 0.04, -0.11);
    const frontDot = new THREE.Mesh(
      new THREE.BoxGeometry(0.0036, 0.0042, 0.0085),
      new THREE.MeshStandardMaterial({ color: 0x9aa494, roughness: 0.35 })
    );
    frontDot.position.set(0, 0.046, -0.11);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.36, 10), sleeveMat);
    forearm.rotation.x = Math.PI * 0.42;
    forearm.position.set(0.075, -0.13, 0.23);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.066, 0.06), skinMat);
    hand.position.set(0, -0.052, 0.068);

    this.rig.add(slide, frame, grip, rearL, rearR, frontPost, frontDot, forearm, hand);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), flashMat);
    this.muzzleFlash.position.set(0, 0.018, -0.14);
    this.muzzleFlash.visible = false;
    this.rig.add(this.muzzleFlash);
  }

  toggle(allowed = true) {
    if (!allowed) {
      this.drawn = false;
      this.root.visible = false;
      return false;
    }
    this.drawn = !this.drawn;
    return this.drawn;
  }

  holster() {
    this.drawn = false;
    this.adsBlend = 0;
    this.root.visible = false;
    this.worldMuzzleLight.intensity = 0;
  }

  fire(camPos, camQuat) {
    if (!this.drawn || this.fireCooldown > 0) return false;
    this.fireCooldown = 0.24;
    this.recoilZ = 0.042;
    this.recoilPitch = 0.105;
    this.muzzleTimer = 0.045;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat);
    this.worldMuzzleLight.position.copy(camPos).addScaledVector(fwd, 0.75);
    this.worldMuzzleLight.intensity = 6.0;
    return true;
  }

  getBlurParams() {
    if (!this.root.visible) return { passes: 4, spread: 1.52 };
    return {
      passes: this.adsBlend > 0.35 ? 0 : 1,
      spread: THREE.MathUtils.lerp(0.38, 0.0, this.adsBlend),
    };
  }

  update(dt, isWalking, adsWanted, envState, time, moving) {
    const clampedDt = Math.min(0.05, dt);
    const active = isWalking && this.drawn;
    this.root.visible = active;

    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - clampedDt);
    if (this.muzzleTimer > 0) {
      this.muzzleTimer = Math.max(0, this.muzzleTimer - clampedDt);
      this.muzzleFlash.visible = active && this.muzzleTimer > 0;
      this.muzzleFlash.rotation.z = time * 40;
      this.worldMuzzleLight.intensity = (this.muzzleTimer / 0.045) * 6.0;
    } else {
      this.muzzleFlash.visible = false;
      this.worldMuzzleLight.intensity = 0;
    }

    if (!active) {
      this.adsBlend = 0;
      return { adsFactor: 0 };
    }

    this.amb.intensity = 0.55 + (envState?.daylightFactor ?? 0.2) * 1.1;
    this.dir.intensity = 0.8 + (envState?.daylightFactor ?? 0.2) * 1.1;

    this.adsBlend += ((adsWanted ? 1 : 0) - this.adsBlend) * Math.min(1, 13 * clampedDt);
    this.recoilZ += (0 - this.recoilZ) * Math.min(1, 14 * clampedDt);
    this.recoilPitch += (0 - this.recoilPitch) * Math.min(1, 12 * clampedDt);

    const hip = new THREE.Vector3(0.145, -0.105, -0.31);
    const ads = new THREE.Vector3(0.0, -0.044, -0.29);
    const pos = new THREE.Vector3().lerpVectors(hip, ads, this.adsBlend);

    const sway = (1.0 - 0.82 * this.adsBlend) * (moving ? 0.011 : 0.003);
    pos.x += Math.cos(time * (moving ? 6.5 : 1.5)) * sway;
    pos.y += Math.sin(time * (moving ? 13.0 : 2.1)) * sway;
    pos.z += this.recoilZ;

    this.rig.position.copy(pos);
    this.rig.rotation.set(this.recoilPitch, 0, 0);
    return { adsFactor: this.adsBlend };
  }
}
