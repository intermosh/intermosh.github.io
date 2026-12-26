import * as THREE from "three";
import { FilmPipeline } from "../render/FilmPipeline.js";

// Shared browser, render and frame lifecycle for every game mode. Mode-specific
// simulation stays behind the frame callback while the migration is incremental.
export class GameRuntime {
  constructor(config, { far = 4600, clearColor = null } = {}) {
    this.renderScale = Math.max(0.5, Math.min(1, config.optics?.renderScale ?? 1));
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.outline = "none";
    document.body.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.cockpitScene = new THREE.Scene();
    if (clearColor !== null)
      this.scene.background = new THREE.Color(clearColor);
    const fov = config.camera?.fov ?? 54,
      aspect = innerWidth / innerHeight;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.2, far);
    this.cockpitCamera = new THREE.PerspectiveCamera(fov, aspect, 0.05, 5);
    this._resizeRenderer();
    this.pipeline = new FilmPipeline(
      this.renderer,
      Math.floor(innerWidth * this.renderer.getPixelRatio()),
      Math.floor(innerHeight * this.renderer.getPixelRatio()),
      config,
    );
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.raf = null;
    this.lastTime = null;
  }
  _resizeRenderer() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * this.renderScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight);
    return ratio;
  }
  resize() {
    const ratio = this._resizeRenderer();
    for (const camera of [this.camera, this.cockpitCamera]) {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    }
    this.pipeline.resize(
      Math.floor(innerWidth * ratio),
      Math.floor(innerHeight * ratio),
    );
  }
  applyConfig(config) {
    const scale = Math.max(0.5, Math.min(1, config.optics?.renderScale ?? 1));
    if (scale !== this.renderScale) {
      this.renderScale = scale;
      this.resize();
    }
  }
  start(callback) {
    this.stop();
    this.lastTime = performance.now() * 0.001;
    const frame = (ms) => {
      this.raf = requestAnimationFrame(frame);
      const now = ms * 0.001,
        realDt = Math.min(0.25, Math.max(0.001, now - this.lastTime));
      this.lastTime = now;
      try {
        callback({ now, realDt, dt: Math.min(0.05, realDt) });
      } catch (error) {
        this.stop();
        throw error;
      }
    };
    this.raf = requestAnimationFrame(frame);
  }
  stop() {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
  }
  dispose() {
    this.stop();
    window.removeEventListener("resize", this._onResize);
    this.pipeline.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// Shared key lifecycle; actions remain mode-specific and receive the same key data.
export function bindKeyboard(handleKey, onBlur = () => {}) {
  const down = (e) => handleKey(e, true),
    up = (e) => handleKey(e, false);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", onBlur);
  };
}

export function bindEditorMessages(handler, channels = []) {
  const listener = (event) => {
    if (
      event.origin !== location.origin ||
      event.source !== window.parent ||
      window.parent === window
    )
      return;
    if (
      event.data &&
      typeof event.data === "object" &&
      typeof event.data.type === "string"
    )
      handler(event.data);
  };
  window.addEventListener("message", listener);
  const open =
    typeof BroadcastChannel === "undefined"
      ? []
      : channels.map((name) => {
          const ch = new BroadcastChannel(name);
          ch.onmessage = (e) => {
            if (e.data && typeof e.data === "object") handler(e.data);
          };
          return ch;
        });
  return () => {
    window.removeEventListener("message", listener);
    for (const ch of open) ch.close();
  };
}
