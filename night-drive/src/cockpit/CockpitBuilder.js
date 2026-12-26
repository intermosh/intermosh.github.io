import * as THREE from 'three';

export class CockpitBuilder {
  constructor(worldScene, cockpitScene, config) {
    this.worldScene = worldScene;
    this.cockpitScene = cockpitScene;
    this.config = config;

    const cCfg = config?.cockpit ?? {};
    this.baseCabinAmbient = cCfg.cabinAmbient ?? 0.85;
    this.baseWindshieldBounce = cCfg.windshieldBounce ?? 1.35;

    this.ambLight = new THREE.AmbientLight(0x1e2c22, this.baseCabinAmbient);
    this.cockpitScene.add(this.ambLight);

    this.windshieldBounceLight = new THREE.DirectionalLight(0x88b996, this.baseWindshieldBounce);
    this.windshieldBounceLight.position.set(-1.2, 1.0, -2.5);
    this.cockpitScene.add(this.windshieldBounceLight);

    const rimLightRight = new THREE.DirectionalLight(0x9abca4, 0.55);
    rimLightRight.position.set(1.2, 0.6, -1.8);
    this.cockpitScene.add(rimLightRight);

    this.cockpitRoot = new THREE.Group();
    this.cockpitScene.add(this.cockpitRoot);

    this.hudRoot = new THREE.Group();
    this.worldScene.add(this.hudRoot);

    this._buildCabinShell();
    this._buildGauges();
    this._buildSteeringWheelAndHand();
    this._buildWipers();
    this._buildWindshieldMist();

    this.applyConfig(config);
    this.wheelAngle = 0;
    this.wiperPhase = 0;
    this.lastRenderedSpeed = -1;
    this.lastHeadlightsOn = true;
  }

  _buildCabinShell() {
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x050504,
      roughness: 0.92,
      metalness: 0.05,
    });
    const pillarCatchMat = new THREE.MeshStandardMaterial({
      color: 0x16221a,
      roughness: 0.72,
      metalness: 0.12,
    });

    const headliner = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 0.34), darkTrimMat);
    headliner.position.set(0.0, 0.59, -0.82);
    headliner.rotation.z = -0.028;
    this.cockpitRoot.add(headliner);

    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.16), darkTrimMat);
    leftPillar.position.set(-0.47, 0.08, -0.82);
    leftPillar.rotation.z = -0.21;
    this.cockpitRoot.add(leftPillar);

    const leftPillarTrim = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.96, 0.05), pillarCatchMat);
    leftPillarTrim.position.set(-0.405, 0.08, -0.82);
    leftPillarTrim.rotation.z = -0.205;
    this.cockpitRoot.add(leftPillarTrim);

    const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.52, 1.12), darkTrimMat);
    this.leftDoorPivot = new THREE.Group();
    this.leftDoorPivot.position.set(-0.48, -0.45, -0.82);
    leftDoor.position.set(-0.04, 0, 0.56);
    this.leftDoorPivot.add(leftDoor);
    this.cockpitRoot.add(this.leftDoorPivot);

    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.16), darkTrimMat);
    rightPillar.position.set(0.92, 0.08, -0.80);
    rightPillar.rotation.z = 0.24;
    this.cockpitRoot.add(rightPillar);

    const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 1.2), darkTrimMat);
    rightDoor.position.set(1.85, -0.45, -0.75);
    this.cockpitRoot.add(rightDoor);

    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.08), darkTrimMat);
    mirrorStem.position.set(0.42, 0.36, -0.74);
    this.cockpitRoot.add(mirrorStem);
    const mirrorBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.05), darkTrimMat);
    mirrorBody.position.set(0.42, 0.305, -0.72);
    this.cockpitRoot.add(mirrorBody);

    const forwardDashDeck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.50, 0.44), darkTrimMat);
    forwardDashDeck.position.set(0.0, -0.365, -0.92);
    this.cockpitRoot.add(forwardDashDeck);

    const lowerKneeDash = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.55, 0.65), darkTrimMat);
    lowerKneeDash.position.set(0.0, -0.655, -0.56);
    this.cockpitRoot.add(lowerKneeDash);

    const hoodArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.23, 0.20, 24, 1, true, Math.PI * 0.54, Math.PI * 0.92),
      darkTrimMat
    );
    hoodArc.rotation.x = Math.PI / 2;
    hoodArc.scale.set(1.0, 1.0, 0.45);
    hoodArc.position.set(0.052, -0.14, -0.60);
    this.cockpitRoot.add(hoodArc);

    const leftDashEdge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.24), darkTrimMat);
    leftDashEdge.position.set(-0.46, -0.185, -0.82);
    leftDashEdge.rotation.z = -0.14;
    this.cockpitRoot.add(leftDashEdge);

    const rightDashEdge = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.24), darkTrimMat);
    rightDashEdge.position.set(0.84, -0.185, -0.82);
    rightDashEdge.rotation.z = 0.08;
    this.cockpitRoot.add(rightDashEdge);

    const gaugeBackplate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.34), darkTrimMat);
    gaugeBackplate.position.set(0.052, -0.22, -0.64);
    this.cockpitRoot.add(gaugeBackplate);
  }

  _buildGauges() {
    this.gaugeCanvas = document.createElement('canvas');
    this.gaugeCanvas.width = 1024;
    this.gaugeCanvas.height = 512;
    this.gaugeCtx = this.gaugeCanvas.getContext('2d');

    this.gaugeTex = new THREE.CanvasTexture(this.gaugeCanvas);
    this.gaugeTex.colorSpace = THREE.SRGBColorSpace;
    this.gaugeTex.minFilter = THREE.LinearFilter;
    this.gaugeTex.magFilter = THREE.LinearFilter;

    this.gaugeMat = new THREE.MeshBasicMaterial({
      map: this.gaugeTex,
      color: new THREE.Color(1, 1, 1),
      transparent: true,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.255, 0.128), this.gaugeMat);
    mesh.position.set(0.048, -0.172, -0.59);
    this.cockpitRoot.add(mesh);

    this._redrawGauges(this.config?.physics?.initialSpeedMph ?? 76, 2400, 0, 'D', true);
  }

  _redrawGauges(speedMph, rpm, laneOffsetNorm, gear, headlightsOn) {
    const ctx = this.gaugeCtx;
    const W = 1024;
    const H = 512;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(4, 10, 12, 0.96)';
    ctx.fillRect(0, 0, W, H);

    const drawDial = (cx, cy, r, tickCount, fillRatio, isSpeedo, labelText) => {
      const startAng = Math.PI * 0.72;
      const endAng = Math.PI * 2.28;
      const totalSweep = endAng - startAng;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, endAng);
      ctx.strokeStyle = 'rgba(185, 225, 232, 0.58)';
      ctx.lineWidth = 10;
      ctx.stroke();

      for (let i = 0; i <= tickCount; i++) {
        const t = i / tickCount;
        const a = startAng + t * totalSweep;
        const rIn = r - 30;
        const rOut = r - 7;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        const active = t <= fillRatio + 0.03;
        ctx.strokeStyle = active ? 'rgba(235, 250, 255, 0.96)' : 'rgba(170, 205, 215, 0.52)';
        ctx.lineWidth = 13;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      if (isSpeedo) {
        const needleAng = startAng + THREE.MathUtils.clamp(fillRatio, 0, 1) * totalSweep;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(needleAng) * (r - 44), cy + Math.sin(needleAng) * (r - 44));
        ctx.lineTo(cx + Math.cos(needleAng) * (r + 4), cy + Math.sin(needleAng) * (r + 4));
        ctx.strokeStyle = 'rgba(255, 72, 58, 0.95)';
        ctx.lineWidth = 12;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      ctx.restore();

      if (labelText !== null) {
        ctx.fillStyle = 'rgba(242, 252, 255, 0.98)';
        ctx.font = 'bold 92px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, cx, cy - 2);
        ctx.fillStyle = 'rgba(175, 210, 220, 0.72)';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.fillText('MPH', cx, cy + 62);
      }
    };

    const rpmFrac = THREE.MathUtils.clamp(rpm / 6500, 0.1, 0.95);
    drawDial(200, 265, 146, 10, rpmFrac, false, null);

    ctx.fillStyle = 'rgba(225, 245, 250, 0.9)';
    ctx.fillRect(142, 232, 116, 22);
    ctx.fillStyle = 'rgba(170, 215, 225, 0.75)';
    ctx.fillRect(156, 206, 88, 16);

    ctx.beginPath();
    ctx.arc(200, 326, 24, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(232, 248, 252, 0.92)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(200, 326, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(235, 252, 255, 0.95)';
    ctx.fill();

    ctx.fillStyle = 'rgba(195, 230, 238, 0.85)';
    ctx.fillRect(388, 72, 205, 18);
    ctx.fillRect(452, 104, 96, 14);
    // Headlights indicator lamp on dashboard cluster
    ctx.fillStyle = headlightsOn ? '#3ef270' : 'rgba(90, 120, 110, 0.35)';
    ctx.beginPath();
    ctx.arc(618, 82, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(110, 175, 190, 0.45)';
    ctx.fillRect(365, 132, 280, 4);

    const steerShift = THREE.MathUtils.clamp(laneOffsetNorm, -1, 1) * 18;
    const cxMid = 510 + steerShift;
    ctx.fillStyle = 'rgba(238, 250, 255, 0.95)';
    ctx.beginPath();
    ctx.roundRect(cxMid - 66, 178, 132, 30, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(cxMid - 92, 226, 184, 34, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(cxMid - 62, 280, 124, 28, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(cxMid - 34, 320, 68, 20, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(110, 175, 190, 0.55)';
    ctx.fillRect(365, 396, 280, 4);

    ctx.fillStyle = headlightsOn ? '#38eb6c' : 'rgba(90, 120, 110, 0.35)';
    ctx.beginPath();
    ctx.arc(384, 434, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(220, 240, 245, 0.85)';
    ctx.fillRect(422, 424, 66, 18);
    ctx.fillRect(514, 424, 34, 18);

    ctx.fillStyle = 'rgba(248, 254, 255, 0.98)';
    ctx.beginPath();
    ctx.roundRect(574, 408, 46, 48, 8);
    ctx.fill();
    ctx.fillStyle = '#081214';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gear, 597, 434);

    const speedFrac = THREE.MathUtils.clamp(speedMph / 140, 0, 1);
    const speedStr = String(Math.round(speedMph));
    drawDial(802, 260, 152, 11, speedFrac, true, speedStr);

    ctx.fillStyle = '#38eb6c';
    ctx.beginPath();
    ctx.arc(822, 426, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(210, 235, 240, 0.85)';
    ctx.fillRect(752, 442, 108, 16);

    this.gaugeTex.needsUpdate = true;
  }

  _buildSteeringWheelAndHand() {
    this.wheelPivot = new THREE.Group();
    this.wheelPivot.position.set(0.048, -0.176, -0.44);
    this.wheelPivot.rotation.x = 0.28;
    this.cockpitRoot.add(this.wheelPivot);

    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0x040403,
      roughness: 0.72,
      metalness: 0.16,
    });

    this.rimR = 0.136;
    const rimTube = 0.019;
    const rimGeo = new THREE.TorusGeometry(this.rimR, rimTube, 18, 48);
    const rimMesh = new THREE.Mesh(rimGeo, wheelMat);
    this.wheelPivot.add(rimMesh);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.034, 24), wheelMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, -0.072, 0.005);
    this.wheelPivot.add(hub);

    const leftSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.020), wheelMat);
    leftSpoke.position.set(-0.072, -0.074, -0.004);
    leftSpoke.rotation.z = 0.18;
    this.wheelPivot.add(leftSpoke);

    const rightSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.020), wheelMat);
    rightSpoke.position.set(0.072, -0.074, -0.004);
    rightSpoke.rotation.z = -0.18;
    this.wheelPivot.add(rightSpoke);

    const botSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.020), wheelMat);
    botSpoke.position.set(0, -0.105, -0.004);
    this.wheelPivot.add(botSpoke);

    this.chromeTrimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xd0e6d6),
    });
    const chromeAccent = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.0075, 0.008), this.chromeTrimMat);
    chromeAccent.position.set(-0.092, -0.024, 0.016);
    chromeAccent.rotation.z = 0.50;
    this.wheelPivot.add(chromeAccent);

    this.handGripNode = new THREE.Group();
    this.wheelPivot.add(this.handGripNode);

    const handMat = new THREE.MeshStandardMaterial({
      color: 0x050403,
      roughness: 0.88,
      metalness: 0.04,
    });

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.046, 0.038), handMat);
    palm.position.set(-0.006, 0.008, 0.014);
    this.handGripNode.add(palm);

    const fingerOffsets = [-0.025, -0.008, 0.009, 0.026];
    for (let i = 0; i < 4; i++) {
      const fx = fingerOffsets[i];
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), handMat);
      knuckle.scale.set(0.95, 1.30, 1.15);
      knuckle.position.set(fx, 0.027, 0.002);
      this.handGripNode.add(knuckle);

      const fingerTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.022, 6, 8), handMat);
      fingerTip.position.set(fx, 0.014, -0.016);
      fingerTip.rotation.x = 0.85;
      this.handGripNode.add(fingerTip);
    }

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.030, 6, 8), handMat);
    thumb.position.set(0.028, -0.015, 0.014);
    thumb.rotation.z = -0.45;
    this.handGripNode.add(thumb);

    this.wristAnchor = new THREE.Object3D();
    this.wristAnchor.position.set(-0.022, -0.018, 0.028);
    this.handGripNode.add(this.wristAnchor);

    const forearmGeo = new THREE.CylinderGeometry(0.026, 0.038, 0.34, 12);
    forearmGeo.translate(0, -0.17, 0);
    forearmGeo.rotateX(-Math.PI / 2);
    this.forearmMesh = new THREE.Mesh(forearmGeo, handMat);
    this.cockpitRoot.add(this.forearmMesh);

    this.elbowTarget = new THREE.Vector3(-0.28, -0.34, -0.10);
    this._tmpWristPos = new THREE.Vector3();
  }

  _buildWipers() {
    this.wipersGroup = new THREE.Group();
    this.cockpitRoot.add(this.wipersGroup);

    const wiperMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const makeBlade = (px) => {
      const pivot = new THREE.Group();
      pivot.position.set(px, -0.22, -0.78);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.52, 0.015), wiperMat);
      blade.position.set(0, 0.25, 0);
      pivot.add(blade);
      pivot.rotation.z = Math.PI * 0.47; // parked flat at bottom of windshield
      this.wipersGroup.add(pivot);
      return pivot;
    };

    this.wiperLeft = makeBlade(-0.28);
    this.wiperRight = makeBlade(0.28);
    this.wipersGroup.visible = false;
  }

  _buildWindshieldMist() {
    const hazeCanvas = document.createElement('canvas');
    hazeCanvas.width = 256;
    hazeCanvas.height = 256;
    const hctx = hazeCanvas.getContext('2d');
    const g = hctx.createRadialGradient(54, 52, 8, 72, 68, 175);
    g.addColorStop(0.0, 'rgba(205, 240, 214, 0.24)');
    g.addColorStop(0.45, 'rgba(135, 185, 148, 0.11)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    hctx.fillStyle = g;
    hctx.fillRect(0, 0, 256, 256);
    const hazeTex = new THREE.CanvasTexture(hazeCanvas);
    this.hazeMat = new THREE.MeshBasicMaterial({
      map: hazeTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      opacity: this.config?.cockpit?.windshieldHazeOpacity ?? 0.72,
    });
    this.hazePlane = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.8), this.hazeMat);
    this.hazePlane.position.set(-0.35, 0.15, -1.8);
    this.hazePlane.renderOrder = 19;
    this.hudRoot.add(this.hazePlane);
  }

  applyConfig(config) {
    this.config = config;
    const c = config?.cockpit ?? {};

    this.baseCabinAmbient = c.cabinAmbient ?? 0.85;
    this.baseWindshieldBounce = c.windshieldBounce ?? 1.35;
    this.ambLight.intensity = this.baseCabinAmbient;
    this.windshieldBounceLight.intensity = this.baseWindshieldBounce;
    this.hazeMat.opacity = c.windshieldHazeOpacity ?? 0.72;

    const gb = c.gaugeBrightness ?? 1.0;
    this.gaugeMat.color.setRGB(gb, gb, gb);

    const sa = c.spokeAccentIntensity ?? 1.0;
    this.chromeTrimMat.color.setRGB(0.816 * sa, 0.902 * sa, 0.839 * sa);

    const ws = c.wheelScale ?? 1.0;
    this.wheelPivot.scale.set(ws, ws, ws);
    this.wheelPivot.position.set(
      c.wheelPosX ?? 0.048,
      c.wheelPosY ?? -0.176,
      c.wheelPosZ ?? -0.44
    );

    const gripRad = THREE.MathUtils.degToRad(c.handGripAngleDeg ?? 126);
    this.handGripNode.position.set(
      Math.cos(gripRad) * this.rimR,
      Math.sin(gripRad) * this.rimR,
      0.006
    );
    this.handGripNode.rotation.z = gripRad - Math.PI * 0.5;
  }

  update(dt, state, envState, time, doorOpenRad = 0.0, cockpitOpacity = 1.0, nukeState = null, lightningFlash = 0.0) {
    if (this.leftDoorPivot) {
      this.leftDoorPivot.rotation.y = -Math.max(0, doorOpenRad);
    }

    // Modulate cabin ambient & pillar bounce smoothly by sky light + day/night cycle + nuke/lightning flash
    const nFlash = nukeState?.flashIntensity ?? 0.0;
    const nBlack = nukeState?.blackout ?? 0.0;
    const nVis = Math.max(0.0, 1.0 - nBlack);
    const dayBounce = 1.0 + (envState?.daylightFactor ?? 0) * 1.15;
    this.ambLight.intensity = (this.baseCabinAmbient * dayBounce + nFlash * 1.1 + lightningFlash * 0.85) * nVis;
    this.windshieldBounceLight.intensity = (this.baseWindshieldBounce * dayBounce + nFlash * 4.5 + lightningFlash * 2.8) * nVis;
    if (envState?.skyHorizon) {
      this.windshieldBounceLight.color
        .setRGB(0.53, 0.73, 0.59)
        .lerp(envState.skyHorizon, 0.35 + (envState.duskFactor ?? 0) * 0.45);
      if (lightningFlash > 0.02) {
        this.windshieldBounceLight.color.lerp(new THREE.Color(0.76, 0.88, 1.0), Math.min(1.0, lightningFlash * 0.75));
      }
      if (nFlash > 0.02) {
        this.windshieldBounceLight.color.lerp(new THREE.Color(1.0, 0.92, 0.76), Math.min(1.0, nFlash * 0.75));
      }
    }

    const baseHaze = this.config?.cockpit?.windshieldHazeOpacity ?? 0.72;
    this.hazePlane.visible = cockpitOpacity > 0.01 && nVis > 0.01;
    this.hazeMat.opacity =
      baseHaze *
      (0.45 + 0.55 * (envState?.bridgeWeight ?? 0) + (envState?.rainAmount ?? 0) * 0.25) *
      cockpitOpacity *
      nVis;

    // Optional windshield wipers
    const wipersMode = this.config?.weather?.wipersMode ?? 'off';
    const wipersActive = wipersMode === 'on' || (wipersMode === 'auto' && (envState?.rainAmount ?? 0) > 0.15);
    if (wipersActive) {
      this.wipersGroup.visible = true;
      const speed = 2.6 + (envState?.rainAmount ?? 0.5) * 1.8;
      this.wiperPhase += dt * speed;
      const sweep = Math.sin(this.wiperPhase) * 0.5 + 0.5;
      const ang = THREE.MathUtils.lerp(Math.PI * 0.47, -Math.PI * 0.26, sweep);
      this.wiperLeft.rotation.z = ang;
      this.wiperRight.rotation.z = ang;
    } else {
      this.wipersGroup.visible = false;
    }

    const roadBuzz =
      Math.sin(time * 28.0) * 0.0025 * Math.min(1, state.speedMph / 60) * (this.config?.physics?.roadBobIntensity ?? 1.0);
    const targetWheelAngle = state.steerAngleVisual + roadBuzz;
    this.wheelAngle += (targetWheelAngle - this.wheelAngle) * Math.min(1, 14.0 * dt);
    this.wheelPivot.rotation.z = this.wheelAngle;

    this.cockpitRoot.updateMatrixWorld(true);
    this.wristAnchor.getWorldPosition(this._tmpWristPos);
    this.cockpitRoot.worldToLocal(this._tmpWristPos);
    this.forearmMesh.position.copy(this._tmpWristPos);
    const elbowLocal = this.elbowTarget.clone();
    this.forearmMesh.lookAt(this.cockpitRoot.localToWorld(elbowLocal));

    const speedRounded = Math.round(state.speedMph);
    const headlightsOn = (envState?.headlightFactor ?? 1) > 0.25;
    const gear = state.reversing ? 'R' : 'D';
    if (
      speedRounded !== this.lastRenderedSpeed ||
      headlightsOn !== this.lastHeadlightsOn ||
      Math.abs(time - (this._lastGaugeRedraw || 0)) > 0.05
    ) {
      this._lastGaugeRedraw = time;
      this.lastRenderedSpeed = speedRounded;
      this.lastHeadlightsOn = headlightsOn;
      this._redrawGauges(state.speedMph, state.rpm, state.laneCenterError, gear, headlightsOn);
    }
  }
}
