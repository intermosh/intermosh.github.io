import * as THREE from "three";

function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Original procedural landmark construction, shared by the linear and spatial worlds.
export class ScenicAssets {
  constructor() {
    this.geoBox1 = new THREE.BoxGeometry(1, 1, 1);
    this.geoCyl1 = new THREE.CylinderGeometry(1, 1, 1, 7);
    this.geoCanopyA = new THREE.IcosahedronGeometry(1, 1);
    this.geoCanopyB = new THREE.DodecahedronGeometry(1, 1);
    this.matFoliageDark = new THREE.MeshStandardMaterial({color:0x09130b, roughness:0.95});
    this.matFoliageMid = new THREE.MeshStandardMaterial({color:0x0f1c13, roughness:0.94});
    this.matTrunk = new THREE.MeshStandardMaterial({color:0x0c0907, roughness:0.95});
    this.matWoodPole = new THREE.MeshStandardMaterial({color:0x16120e, roughness:0.92});
    this.matConcrete = new THREE.MeshStandardMaterial({
      color: 0x1d231f,
      roughness: 0.9,
    });
    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0x090d0a,
      roughness: 0.85,
      metalness: 0.2,
    });
    this.matPylonLine = new THREE.LineBasicMaterial({
      color: 0x121710,
      transparent: true,
      opacity: 0.88,
    });
    this.matWire = new THREE.LineBasicMaterial({
      color: 0x090b0b,
      transparent: true,
      opacity: 0.75,
    });
    this._initUrbanTrain();
    this.spline = { roadHalfWidth: 6, getFrameAt: () => this.currentFrame };
  }
  rail(group, x, z) {
    this.currentFrame = {
      pos: new THREE.Vector3(x, 0, z),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      fwd: new THREE.Vector3(0, 0, -1),
      yaw: 0,
    };
    this._addUrbanRailCrossing(group, 0);
    return group.children[group.children.length - 1];
  }
  dispose() {
    for (const name of [
      "geoBox1",
      "geoCyl1",
      "geoCanopyA",
      "geoCanopyB",
      "matFoliageDark",
      "matFoliageMid",
      "matTrunk",
      "matWoodPole",
      "matConcrete",
      "steelMat",
      "matPylonLine",
      "matWire",
      "railTrainBody",
      "railTrainDark",
      "railTrainWindow",
      "railTrainRed",
      "railTrainWhite",
    ])
      this[name].dispose();
  }
  _addTreeCluster(group, f, side, latDist, scale, seed, inwardMult = 0.45) {
    const basePos = f.pos.clone().addScaledVector(f.right, side * latDist);
    const trunkH = (3.4 + seededRand(seed + 1) * 2.2) * scale;
    const trunkR = (0.26 + seededRand(seed + 2) * 0.14) * scale;

    const trunk = new THREE.Mesh(this.geoCyl1, this.matTrunk);
    trunk.scale.set(trunkR, trunkH, trunkR);
    trunk.position.copy(basePos).addScaledVector(f.up, trunkH * 0.5);
    trunk.rotation.y = f.yaw;
    group.add(trunk);

    // Multi-crown foliage canopy framing the roadside without closing the center sky corridor
    const mat = seededRand(seed + 3) > 0.45 ? this.matFoliageDark : this.matFoliageMid;
    const crownCount = 3;
    for (let k = 0; k < crownCount; k++) {
      const rCrown = (2.6 + seededRand(seed + 10 + k) * 2.0) * scale;
      const geo = k % 2 === 0 ? this.geoCanopyA : this.geoCanopyB;
      const crown = new THREE.Mesh(geo, mat);
      const inward = -side * (0.45 + k * 0.45) * inwardMult * scale;
      const upOff = trunkH + (0.9 + k * 1.55 + seededRand(seed + 20 + k) * 1.3) * scale;
      const fwdOff = (seededRand(seed + 30 + k) - 0.5) * 3.5;

      crown.scale.set(rCrown * 1.0, rCrown * 0.90, rCrown * 1.08);
      crown.position
        .copy(basePos)
        .addScaledVector(f.right, inward)
        .addScaledVector(f.up, upOff)
        .addScaledVector(f.fwd, fwdOff);
      crown.rotation.set(
        seededRand(seed + 40 + k) * 3.1,
        seededRand(seed + 50 + k) * 3.1,
        seededRand(seed + 60 + k) * 3.1
      );
      group.add(crown);
    }
  }

  _addRusticBarrier(group, f, side, latDist, length = 6.5) {
    const basePos = f.pos.clone().addScaledVector(f.right, side * latDist);
    const barMat = this.matWoodPole;

    // Two A-frame posts + horizontal weathered rail (Photo 2 left foreground!)
    const rail = new THREE.Mesh(this.geoBox1, barMat);
    rail.scale.set(0.18, 0.22, length);
    rail.position.copy(basePos).addScaledVector(f.up, 0.82);
    rail.rotation.y = f.yaw;
    group.add(rail);

    for (const dz of [-length * 0.34, length * 0.34]) {
      for (const tilt of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(this.geoBox1, barMat);
        leg.scale.set(0.14, 1.05, 0.14);
        leg.position
          .copy(basePos)
          .addScaledVector(f.fwd, dz)
          .addScaledVector(f.right, tilt * 0.45)
          .addScaledVector(f.up, 0.46);
        leg.rotation.set(0, f.yaw, tilt);
        group.add(leg);
      }
    }
  }

  _addCountrySigns(group, f, side, latDist) {
    const basePos = f.pos.clone().addScaledVector(f.right, side * latDist);
    const poleH = 3.2;
    const pole = new THREE.Mesh(this.geoCyl1, this.steelMat);
    pole.scale.set(0.055, poleH, 0.055);
    pole.position.copy(basePos).addScaledVector(f.up, poleH * 0.5);
    group.add(pole);

    // Upper circular warning/restriction sign silhouette (Photo 2)
    const circle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16), this.steelMat);
    circle.rotation.x = Math.PI * 0.5;
    circle.rotation.z = f.yaw;
    circle.position.copy(basePos).addScaledVector(f.up, poleH - 0.12);
    group.add(circle);

    // Lower triangular yield/warning sign silhouette (Photo 2)
    const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 3), this.steelMat);
    tri.rotation.x = Math.PI * 0.5;
    tri.rotation.y = Math.PI;
    tri.position.copy(basePos).addScaledVector(f.up, poleH - 0.92);
    group.add(tri);

    // Small rectangular plate underneath
    const plate = new THREE.Mesh(this.geoBox1, this.steelMat);
    plate.scale.set(0.55, 0.24, 0.06);
    plate.position.copy(basePos).addScaledVector(f.up, poleH - 1.46);
    plate.rotation.y = f.yaw;
    group.add(plate);
  }

  _addMistySilhouettes(group, f, latDist) {
    // Distant pair of dark blurred silhouettes walking side by side in the fog (Photo 2!)
    for (const dx of [-0.52, 0.46]) {
      const pPos = f.pos.clone().addScaledVector(f.right, latDist + dx);
      const torso = new THREE.Mesh(this.geoCyl1, this.steelMat);
      torso.scale.set(0.24, 1.38, 0.18);
      torso.position.copy(pPos).addScaledVector(f.up, 0.85);
      group.add(torso);

      const head = new THREE.Mesh(this.geoCanopyA, this.steelMat);
      head.scale.set(0.15, 0.17, 0.15);
      head.position.copy(pPos).addScaledVector(f.up, 1.68);
      group.add(head);
    }
  }

  _addUtilityPoleAndWires(group, f, side, latDist, height, hasCrossbar = true) {
    const basePos = f.pos.clone().addScaledVector(f.right, side * latDist);
    const pole = new THREE.Mesh(this.geoCyl1, this.matWoodPole);
    pole.scale.set(0.11, height, 0.11);
    pole.position.copy(basePos).addScaledVector(f.up, height * 0.5);
    group.add(pole);

    if (hasCrossbar) {
      const cross = new THREE.Mesh(this.geoBox1, this.matWoodPole);
      cross.scale.set(2.1, 0.11, 0.11);
      cross.position.copy(basePos).addScaledVector(f.up, height - 0.55);
      cross.rotation.y = f.yaw;
      group.add(cross);

      const cross2 = new THREE.Mesh(this.geoBox1, this.matWoodPole);
      cross2.scale.set(1.5, 0.09, 0.09);
      cross2.position.copy(basePos).addScaledVector(f.up, height - 1.35);
      cross2.rotation.y = f.yaw;
      group.add(cross2);
    }
    return basePos;
  }

  _addCatenaryWire(group, pA, pB, sag = 0.85) {
    const pts = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = new THREE.Vector3().lerpVectors(pA, pB, t);
      p.y -= 4 * sag * t * (1 - t);
      pts.push(p.x, p.y, p.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Line(g, this.matWire));
  }

  _addLatticePylon(group, basePos, yaw, height = 28.0, style = "tall") {
    const verts = [];
    const pushSeg = (ax, ay, az, bx, by, bz) => {
      verts.push(ax, ay, az, bx, by, bz);
    };

    const baseHalf = style === "y" ? 2.4 : 3.2;
    const topHalf = style === "y" ? 0.85 : 0.65;
    const tiers = 5;

    const getCorners = (yNorm) => {
      const y = yNorm * height;
      const w =
        style === "y" && yNorm > 0.68
          ? THREE.MathUtils.lerp(topHalf, 3.6, (yNorm - 0.68) / 0.32)
          : THREE.MathUtils.lerp(baseHalf, topHalf, Math.pow(yNorm, 0.85));
      const d =
        style === "y" && yNorm > 0.68
          ? topHalf * 0.85
          : THREE.MathUtils.lerp(baseHalf * 0.9, topHalf * 0.85, yNorm);
      return [
        [-w, y, -d],
        [w, y, -d],
        [w, y, d],
        [-w, y, d],
      ];
    };

    for (let t = 0; t < tiers; t++) {
      const y0 = t / tiers;
      const y1 = (t + 1) / tiers;
      const c0 = getCorners(y0);
      const c1 = getCorners(y1);

      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        // Corner legs
        pushSeg(...c0[i], ...c1[i]);
        // Horizontal ring
        pushSeg(...c1[i], ...c1[j]);
        // X-bracing per face
        pushSeg(...c0[i], ...c1[j]);
        pushSeg(...c0[j], ...c1[i]);
      }
    }

    const wireAnchors = [];
    if (style === "tall") {
      // Pointed spire peak + dual crossarms like Photo 3
      const cTop = getCorners(1.0);
      const spireH = height * 1.15;
      for (let i = 0; i < 4; i++) pushSeg(...cTop[i], 0, spireH, 0);

      for (const armFrac of [0.7, 0.82, 0.94]) {
        const yArm = height * armFrac;
        const armSpan = armFrac > 0.9 ? 4.8 : armFrac > 0.75 ? 5.6 : 6.2;
        const yDrop = yArm - 0.85;
        pushSeg(-armSpan, yArm, 0, armSpan, yArm, 0);
        pushSeg(-armSpan, yArm, 0, -topHalf, yDrop, 0);
        pushSeg(armSpan, yArm, 0, topHalf, yDrop, 0);
        pushSeg(-armSpan * 0.9, yArm, 0, -armSpan * 0.9, yArm - 0.6, 0);
        pushSeg(armSpan * 0.9, yArm, 0, armSpan * 0.9, yArm - 0.6, 0);
        wireAnchors.push(new THREE.Vector3(-armSpan * 0.9, yArm - 0.5, 0));
        wireAnchors.push(new THREE.Vector3(armSpan * 0.9, yArm - 0.5, 0));
      }
    } else {
      // Y-cup pylon top crossbar (far right pylon in Photo 3!)
      const cTop = getCorners(1.0);
      pushSeg(...cTop[0], ...cTop[1]);
      pushSeg(...cTop[2], ...cTop[3]);
      pushSeg(cTop[0][0], cTop[0][1], 0, cTop[1][0], cTop[1][1], 0);
      wireAnchors.push(new THREE.Vector3(cTop[0][0], cTop[0][1], 0));
      wireAnchors.push(new THREE.Vector3(cTop[1][0], cTop[1][1], 0));
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    const lines = new THREE.LineSegments(geo, this.matPylonLine);
    lines.userData.powerPylon = true;
    lines.position.copy(basePos);
    lines.rotation.y = yaw;
    group.add(lines);

    // Transform local wire anchors to world space for catenary wire connections
    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yaw,
    );
    return wireAnchors.map((v) => v.clone().applyQuaternion(quat).add(basePos));
  }

  _pylonWireAnchors(f, sideOffset, height) {
    const base = f.pos.clone().addScaledVector(f.right, sideOffset);
    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      f.yaw,
    );
    const result = [];
    for (const [frac, span] of [
      [0.7, 6.2],
      [0.82, 5.6],
      [0.94, 4.8],
    ]) {
      for (const sign of [-1, 1])
        result.push(
          new THREE.Vector3(sign * span * 0.9, height * frac - 0.5, 0)
            .applyQuaternion(quat)
            .add(base),
        );
    }
    return result;
  }

  _initUrbanTrain() {
    // Shared materials live as long as the world; the train meshes belong to their crossing chunk.
    this.railTrainBody = new THREE.MeshStandardMaterial({
      color: 0x89928c,
      metalness: 0.5,
      roughness: 0.5,
    });
    this.railTrainDark = new THREE.MeshStandardMaterial({
      color: 0x17201d,
      roughness: 0.8,
    });
    this.railTrainWindow = new THREE.MeshBasicMaterial({ color: 0x95d9d2 });
    this.railTrainRed = new THREE.MeshBasicMaterial({ color: 0xff3822 });
    this.railTrainWhite = new THREE.MeshBasicMaterial({ color: 0xffe3ab });
  }

  _createUrbanTrain() {
    const group = new THREE.Group();
    const box = (mat, x, y, z, sx, sy, sz) => {
      const mesh = new THREE.Mesh(this.geoBox1, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      group.add(mesh);
      return mesh;
    };
    // One instanced draw for all windows, rather than dozens of separate meshes.
    const windows = new THREE.InstancedMesh(
      this.geoBox1,
      this.railTrainWindow,
      42,
    );
    const windowTransform = new THREE.Object3D();
    let windowIndex = 0;
    // Local Z is the train's longitudinal axis; it is rotated across the road as a unit.
    for (let k = 0; k < 3; k++) {
      const z = k * 9.9;
      box(this.railTrainDark, 0, 0.22, z, 2.8, 0.4, 9.4);
      box(this.railTrainBody, 0, 1.55, z, 2.8, 2.45, 9.4);
      box(this.railTrainDark, 0, 2.84, z, 2.85, 0.15, 9.5);
      for (const side of [-1, 1]) {
        box(this.railTrainDark, side * 1.411, 1.92, z, 0.025, 1.1, 8.8);
        for (let j = -3; j <= 3; j++) {
          windowTransform.position.set(side * 1.43, 1.96, z + j * 1.16);
          windowTransform.scale.set(0.04, 0.72, 0.88);
          windowTransform.updateMatrix();
          windows.setMatrixAt(windowIndex++, windowTransform.matrix);
        }
        for (const dz of [-2.35, 2.35])
          box(this.railTrainDark, side * 1.435, 1.05, z + dz, 0.04, 1.8, 0.06);
      }
    }
    windows.instanceMatrix.needsUpdate = true;
    group.add(windows);
    for (const x of [-0.82, 0.82]) {
      box(this.railTrainRed, x, 1.34, 24.52, 0.34, 0.26, 0.06);
      box(this.railTrainWhite, x, 1.34, -4.72, 0.3, 0.22, 0.06);
    }
    return group;
  }

  _addUrbanRailCrossing(group, sCross) {
    const f = this.spline.getFrameAt(sCross),
      root = new THREE.Group();
    root.position.copy(f.pos);
    root.rotation.y = f.yaw;
    root.userData.railCrossing = true;
    root.userData.railS = sCross;
    const box = (mat, x, y, z, sx, sy, sz) => {
      const mesh = new THREE.Mesh(this.geoBox1, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      root.add(mesh);
      return mesh;
    };
    // One continuous transverse bridge. The road is completely clear under the span.
    const span = 140,
      deckTop = 8.2;
    box(this.matConcrete, 0, 7.6, 0, span, 1.2, 7.4).userData.railDeck = true;
    const posts = new THREE.InstancedMesh(this.geoBox1, this.steelMat, 70);
    const postTransform = new THREE.Object3D();
    let postIndex = 0;
    for (const z of [-3.35, 3.35]) {
      box(this.steelMat, 0, 8.45, z, span, 0.6, 0.16);
      box(this.steelMat, 0, 9.25, z, span, 0.12, 0.12);
      for (let x = -68; x <= 68; x += 4) {
        postTransform.position.set(x, 8.85, z);
        postTransform.scale.set(0.12, 0.85, 0.12);
        postTransform.updateMatrix();
        posts.setMatrixAt(postIndex++, postTransform.matrix);
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    root.add(posts);
    // Rail tracks and deep longitudinal girders make the alignment visually unambiguous.
    for (const z of [-0.75, 0.75])
      box(this.steelMat, 0, 8.27, z, span, 0.14, 0.12);
    for (const z of [-2.25, 2.25])
      box(this.steelMat, 0, 6.88, z, span, 0.3, 0.28);
    for (const x of [
      -(this.spline.roadHalfWidth + 4.5),
      this.spline.roadHalfWidth + 4.5,
      -49,
      49,
    ]) {
      box(this.matConcrete, x, 3.45, 0, 2.2, 6.9, 5.6);
      box(this.matConcrete, x, 6.85, 0, 4, 0.4, 7);
    }
    const train = this._createUrbanTrain();
    train.rotation.y = Math.PI / 2;
    train.position.y = deckTop + 0.12;
    root.add(train);
    root.railTrain = train;
    root.railStartTime = null;
    group.add(root);
  }
}
