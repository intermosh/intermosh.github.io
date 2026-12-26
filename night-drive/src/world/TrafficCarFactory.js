import * as THREE from 'three';

function createTailGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(255, 210, 170, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 72, 36, 0.88)');
  g.addColorStop(0.5, 'rgba(215, 28, 14, 0.25)');
  g.addColorStop(1.0, 'rgba(120, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeadGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(255, 250, 240, 1.0)');
  g.addColorStop(0.22, 'rgba(255, 216, 155, 0.85)');
  g.addColorStop(0.55, 'rgba(240, 158, 86, 0.22)');
  g.addColorStop(1.0, 'rgba(120, 60, 20, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Shared car geometry/material owner. Each instance owns its textures and
// reusable paint; individual cars own their generated geometry and lamps.
export class TrafficCarFactory {
  constructor(config) {
    this.config = config;
    this.tailGlowTex = createTailGlowTexture();
    this.headGlowTex = createHeadGlowTexture();

    this.bodyMatDark = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x0b110d),
      roughness: 0.42,
      metalness: 0.55,
    });
    this.bodyMatSilver = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x889390),
      roughness: 0.36,
      metalness: 0.48,
    });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x050806),
      roughness: 0.2,
      metalness: 0.7,
    });
    this.tireMat = new THREE.MeshBasicMaterial({ color: 0x050605 });
    this.plateMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ec });

  }
  _buildCarMesh(type, brightTails = true, silverBody = false) {
    const root = new THREE.Group();
    const isSUV = type === 'suv';
    const w = isSUV ? 1.92 : 1.86;
    const bodyH = isSUV ? 0.74 : 0.62;
    const cabH = isSUV ? 0.58 : 0.46;
    const len = isSUV ? 4.55 : 4.65;

    const bodyMat = silverBody ? this.bodyMatSilver : this.bodyMatDark;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, len), bodyMat);
    lower.position.y = 0.28 + bodyH * 0.5;
    root.add(lower);

    const cabLen = isSUV ? len * 0.58 : len * 0.46;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, cabH, cabLen), this.glassMat);
    cab.position.set(0, 0.28 + bodyH + cabH * 0.46, isSUV ? 0.15 : 0.08);
    root.add(cab);

    const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) {
      for (const sz of [-1.42, 1.42]) {
        const wheel = new THREE.Mesh(wheelGeo, this.tireMat);
        wheel.position.set(sx * (w * 0.47), 0.33, sz);
        root.add(wheel);
      }
    }

    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), this.plateMat);
    plate.position.set(0, 0.28 + bodyH * 0.46, len * 0.5 + 0.015);
    root.add(plate);

    const tailY = 0.28 + bodyH * 0.64;
    const tailZ = len * 0.5 + 0.02;
    const tailX = w * 0.37;
    const tailColor = brightTails ? 0xff3b22 : 0xb83828;
    const tailMat = new THREE.MeshBasicMaterial({ color: tailColor });
    const tailSprites = [];
    const glowGain = this.config?.world?.taillightGlow ?? 0.92;

    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), tailMat);
      lens.position.set(sx * tailX, tailY, tailZ);
      root.add(lens);

      const baseOp = brightTails ? 1.0 : 0.48;
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.tailGlowTex,
          color: brightTails ? 0xff542e : 0xcc4422,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: Math.min(1.0, baseOp * glowGain),
        })
      );
      glow.position.set(sx * tailX, tailY, tailZ + 0.05);
      const scale = brightTails ? 1.85 : 1.05;
      glow.scale.set(scale, scale * 0.85, 1);
      root.add(glow);
      tailSprites.push(glow);
    }

    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5e0 });
    const headSprites = [];
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.13), headMat);
      hl.rotation.y = Math.PI;
      hl.position.set(sx * tailX, 0.66, -len * 0.5 - 0.015);
      root.add(hl);

      const hGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.headGlowTex,
          color: 0xffd7a4,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.85,
        })
      );
      hGlow.position.set(sx * tailX, 0.66, -len * 0.5 - 0.06);
      hGlow.scale.set(2.4, 2.1, 1);
      root.add(hGlow);
      headSprites.push(hGlow);
    }

    return { root, tailMat, tailSprites, headSprites, baseWeight: brightTails ? 1.0 : 0.48 };
  }

  disposeMesh(root) {
    const shared = new Set([this.bodyMatDark, this.bodyMatSilver, this.glassMat, this.tireMat, this.plateMat]);
    const geometries = new Set(), materials = new Set();
    root.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material]))
        if (!shared.has(m)) materials.add(m);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }
  dispose() {
    for (const name of ['bodyMatDark','bodyMatSilver','glassMat','tireMat','plateMat','tailGlowTex','headGlowTex']) this[name].dispose();
  }
}
