import * as THREE from 'three';

/**
 * Exterior 3D representation of the player's car in worldScene.
 * Rendered during exiting / walking / entering so when the player turns around
 * or walks beside the vehicle they see their parked sedan with glowing headlights
 * and taillights casting reflections onto the wet asphalt.
 */
export class PlayerCarMesh {
  constructor(worldScene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    if (worldScene) {
      worldScene.add(this.group);
    }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x10141a,
      roughness: 0.24,
      metalness: 0.72,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x07090c,
      roughness: 0.65,
      metalness: 0.35,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0d151d,
      roughness: 0.12,
      metalness: 0.55,
      transparent: true,
      opacity: 0.84,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x07080a,
      roughness: 0.88,
      metalness: 0.08,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x5c6670,
      roughness: 0.32,
      metalness: 0.85,
    });

    // Build sleek 90s sedan side profile in (z, y) extruded along X
    const profile = new THREE.Shape();
    profile.moveTo(-2.12, 0.24); // front bumper bottom
    profile.lineTo(-2.18, 0.44); // front bumper face
    profile.lineTo(-2.08, 0.62); // front grille top
    profile.lineTo(-1.02, 0.74); // sloped hood
    profile.lineTo(-0.46, 1.24); // windshield rake
    profile.lineTo(0.62, 1.25); // roof line
    profile.lineTo(1.24, 0.84); // rear window rake
    profile.lineTo(1.98, 0.78); // trunk deck
    profile.lineTo(2.14, 0.62); // rear lip
    profile.lineTo(2.14, 0.27); // rear bumper bottom
    profile.lineTo(-2.12, 0.24);

    const chassisGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
      curveSegments: 8,
    });
    // ExtrudeGeometry extrudes along +Z from 2D (x, y). Map shape-X -> local Z, extrusion -> local X.
    chassisGeo.rotateY(-Math.PI * 0.5);
    chassisGeo.translate(0.86, 0, 0);
    const chassis = new THREE.Mesh(chassisGeo, bodyMat);
    this.group.add(chassis);

    // Front & rear recessed dark bumpers / lower valence
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.19, 0.14), trimMat);
    frontBumper.position.set(0, 0.31, -2.18);
    this.group.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.20, 0.14), trimMat);
    rearBumper.position.set(0, 0.34, 2.16);
    this.group.add(rearBumper);

    // Dark front grille
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.06), trimMat);
    grille.position.set(0, 0.50, -2.14);
    this.group.add(grille);

    // Windshield & rear glass inserts
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.76), glassMat);
    windshield.position.set(0, 1.01, -0.76);
    windshield.rotation.x = -0.82;
    this.group.add(windshield);

    const rearWindow = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.72), glassMat);
    rearWindow.position.set(0, 1.04, 0.96);
    rearWindow.rotation.x = Math.PI + 0.96;
    this.group.add(rearWindow);

    // Right side cabin windows (dark tinted glass)
    const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.38), glassMat);
    rightGlass.position.set(0.92, 1.01, 0.08);
    rightGlass.rotation.y = Math.PI * 0.5;
    this.group.add(rightGlass);

    // Subtle left rear quarter glass (behind driver door)
    const leftRearGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.36), glassMat);
    leftRearGlass.position.set(-0.92, 1.01, 0.56);
    leftRearGlass.rotation.y = -Math.PI * 0.5;
    this.group.add(leftRearGlass);

    // Side mirrors
    const mirrorGeo = new THREE.BoxGeometry(0.18, 0.10, 0.11);
    const leftMirror = new THREE.Mesh(mirrorGeo, bodyMat);
    leftMirror.position.set(-0.99, 0.80, -0.66);
    this.group.add(leftMirror);

    const rightMirror = new THREE.Mesh(mirrorGeo, bodyMat);
    rightMirror.position.set(0.99, 0.80, -0.66);
    this.group.add(rightMirror);

    // Animated hinged driver-side door (pivots around front A-pillar hinge at x=-0.92, z=-0.68)
    this.driverDoorPivot = new THREE.Group();
    this.driverDoorPivot.position.set(-0.92, 0.54, -0.68);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.96), bodyMat);
    doorPanel.position.set(-0.02, 0, 0.48);
    this.driverDoorPivot.add(doorPanel);

    const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.34), glassMat);
    doorGlass.position.set(-0.04, 0.40, 0.50);
    doorGlass.rotation.y = -Math.PI * 0.5;
    this.driverDoorPivot.add(doorGlass);

    // Door upper window frame posts
    const doorTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.88), trimMat);
    doorTopBar.position.set(-0.02, 0.58, 0.52);
    this.driverDoorPivot.add(doorTopBar);
    const doorRearBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.05), trimMat);
    doorRearBar.position.set(-0.02, 0.40, 0.94);
    this.driverDoorPivot.add(doorRearBar);
    this.group.add(this.driverDoorPivot);

    // Four wheels with rims
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 22);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.23, 14);
    rimGeo.rotateZ(Math.PI * 0.5);
    const wheelCoords = [
      [-0.86, 0.32, -1.36],
      [0.86, 0.32, -1.36],
      [-0.86, 0.32, 1.38],
      [0.86, 0.32, 1.38],
    ];
    for (const [wx, wy, wz] of wheelCoords) {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(wx, wy, wz);
      this.group.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.set(wx, wy, wz);
      this.group.add(rim);
    }

    // Dual front headlights (warm-white / cyan-tinted halogen glow with soft radial halo)
    const makeRadialGlowTex = (r, g, b) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0.0, `rgba(${r},${g},${b},1.0)`);
      grad.addColorStop(0.32, `rgba(${r},${g},${b},0.48)`);
      grad.addColorStop(0.7, `rgba(${r},${g},${b},0.12)`);
      grad.addColorStop(1.0, `rgba(${r},${g},${b},0.0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
    this.headlightHaloMat = new THREE.MeshBasicMaterial({
      color: 0xe6f5ff,
      map: makeRadialGlowTex(230, 245, 255),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const headGeo = new THREE.BoxGeometry(0.28, 0.11, 0.06);
    const haloGeo = new THREE.PlaneGeometry(0.86, 0.56);

    this.headlights = [];
    for (const sx of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(headGeo, this.headlightMat);
      lamp.position.set(sx, 0.51, -2.16);
      this.group.add(lamp);

      const halo = new THREE.Mesh(haloGeo, this.headlightHaloMat);
      halo.position.set(sx, 0.51, -2.21);
      halo.rotation.y = Math.PI;
      this.group.add(halo);
      this.headlights.push(lamp, halo);
    }

    // Dual rear taillights + brake-boosted radial glow
    this.taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2218 });
    this.taillightHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff3020,
      map: makeRadialGlowTex(255, 48, 32),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const tailGeo = new THREE.BoxGeometry(0.32, 0.11, 0.05);
    const tailHaloGeo = new THREE.PlaneGeometry(0.92, 0.52);
    for (const sx of [-0.64, 0.64]) {
      const lamp = new THREE.Mesh(tailGeo, this.taillightMat);
      lamp.position.set(sx, 0.66, 2.15);
      this.group.add(lamp);

      const halo = new THREE.Mesh(tailHaloGeo, this.taillightHaloMat);
      halo.position.set(sx, 0.66, 2.19);
      this.group.add(halo);
    }
  }

  /**
   * Synchronize world transform, door opening angle, and light state.
   */
  update(visible, carGroundPos, lookFwd, carRight, doorOpenRad, envState, isBraking) {
    this.group.visible = Boolean(visible);
    if (!this.group.visible) return;

    this._fwd = this._fwd || new THREE.Vector3();
    this._right = this._right || new THREE.Vector3();
    this._up = this._up || new THREE.Vector3();
    this._basis = this._basis || new THREE.Matrix4();

    this._fwd.copy(lookFwd).normalize();
    this._right.copy(carRight).normalize();
    this._up.crossVectors(this._right, this._fwd).normalize();

    this._basis.makeBasis(this._right, this._up, this._fwd.clone().negate());
    this.group.quaternion.setFromRotationMatrix(this._basis);

    // Offset car chassis +0.28m right of driver eye position so driver sits on the left seat
    this.group.position.copy(carGroundPos).addScaledVector(this._right, 0.28);

    // Open driver door outward (-Y rotation swings +Z panel outward to -X)
    this.driverDoorPivot.rotation.y = -doorOpenRad;

    // Update headlights & taillights intensity
    const hl = Math.max(0, Math.min(1, envState?.headlightFactor ?? 0));
    const headOn = hl > 0.04;
    for (const m of this.headlights) {
      m.visible = headOn;
    }
    if (headOn) {
      this.headlightMat.color.setRGB(
        0.95 * (0.4 + 0.8 * hl),
        0.99 * (0.4 + 0.8 * hl),
        1.0 * (0.45 + 0.8 * hl)
      );
      this.headlightHaloMat.opacity = 0.32 + 0.55 * hl;
    }

    const tailBoost = isBraking ? 1.0 : 0.25 + 0.55 * hl;
    this.taillightMat.color.setRGB(1.0 * tailBoost + 0.25, 0.09 * tailBoost, 0.06 * tailBoost);
    this.taillightHaloMat.opacity = isBraking ? 0.88 : 0.28 + 0.45 * hl;
  }
}
