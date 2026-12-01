import * as THREE from 'three';

export const QUALITY = {
  mobile: { pixelRatio: 1.0,  shadows: false, shadowMap: 512,  fog: 0.021, post: true,  aniso: 2, flashlightShadow: false, dust: 70 },
  low:    { pixelRatio: 0.75, shadows: false, shadowMap: 512,  fog: 0.020, post: false, aniso: 1, flashlightShadow: false, dust: 0 },
  medium: { pixelRatio: 1.0,  shadows: true,  shadowMap: 1024, fog: 0.023, post: true,  aniso: 2, flashlightShadow: false, dust: 120 },
  high:   { pixelRatio: 1.0,  shadows: true,  shadowMap: 2048, fog: 0.025, post: true,  aniso: 4, flashlightShadow: true,  dust: 260 },
  ultra:  { pixelRatio: 1.5,  shadows: true,  shadowMap: 4096, fog: 0.027, post: true,  aniso: 8, flashlightShadow: true,  dust: 420 }
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = null;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 220);
    this.clock = new THREE.Clock();
    this.qualityName = 'high';
    this.quality = QUALITY.high;
    this.shakeAmount = 0;
    this._reportedFps = 0;
    this._frames = 0;
    this._fpsTime = 0;
  }

  init() {
    let gl;
    try {
      const canvas = this.canvas;
      gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
      if (!gl) gl = canvas.getContext('webgl', { antialias: true });
      if (!gl) throw new Error('no-context');
    } catch (e) {
      return false;
    }
    if (!gl) return false;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context: gl,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x050505, 1);

    this.scene.fog = new THREE.FogExp2(0x05070a, 0.025);
    this.scene.background = new THREE.Color(0x05070a);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    return true;
  }

  setQuality(name) {
    this.qualityName = name;
    this.quality = QUALITY[name] || QUALITY.high;
    if (!this.renderer) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.shadowMap.enabled = this.quality.shadows;
    if (this.scene.fog) this.scene.fog.density = this.quality.fog;
    this.resize();
  }

  resize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    // portrait screens get a wider vertical FOV so the corridor still reads
    const base = this.baseFov || this.camera.fov;
    this.camera.fov = w < h ? Math.min(92, base * (1 + (1 - w / h) * 0.42)) : base;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(w, h, false);
    if (this.composer && this.composer.setSize) this.composer.setSize(w, h);
  }

  get fps() { return this._reportedFps; }

  beginFrame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this._frames++;
    this._fpsTime += dt;
    if (this._fpsTime >= 0.5) {
      this._reportedFps = Math.round(this._frames / this._fpsTime);
      this._frames = 0; this._fpsTime = 0;
    }
    return dt;
  }

  render() {
    if (this.composer && this.quality.post && this.postEnabled !== false) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
