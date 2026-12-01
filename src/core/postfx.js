import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Cinematic film pass: vignette, grain, chromatic aberration, subtle scanlines,
 * cold colour grade with a warm highlight lift, plus a "dread" distortion used
 * by the horror system when THE GUEST is near.
 */
const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uVignette: { value: 1.0 },
    uDread: { value: 0.0 },
    uFlash: { value: 0.0 },
    uAspect: { value: 1.0 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uDread, uFlash, uAspect;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r = length(c * vec2(uAspect, 1.0));

      // dread: breathing warp toward the edges + horizontal tearing
      float dread = uDread;
      uv += c * dread * 0.055 * sin(uTime * 2.1 + r * 9.0);
      float tear = step(0.9965, hash(vec2(floor(uv.y * 240.0), floor(uTime * 12.0))));
      uv.x += tear * dread * 0.02 * (hash(vec2(uTime, uv.y)) - 0.5);

      // chromatic aberration grows with dread and radius
      float ab = (0.0012 + 0.006 * dread) * (0.4 + r * 1.6);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + vec2(ab, 0.0)).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - vec2(ab, 0.0)).b;

      // colour grade: cool shadows, warm highlights, slight desaturation
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), 0.18);
      col = mix(col, col * vec3(0.86, 0.94, 1.12), smoothstep(0.55, 0.0, l));
      col = mix(col, col * vec3(1.12, 1.02, 0.86), smoothstep(0.5, 1.0, l));
      col = pow(col, vec3(0.94));

      // vignette
      float vig = smoothstep(1.25, 0.35, r * uVignette);
      col *= mix(0.55, 1.0, vig);

      // film grain
      float g = hash(uv * vec2(1920.0, 1080.0) + uTime * 57.0);
      col += (g - 0.5) * uGrain;

      // scanline hint
      col *= 1.0 - 0.03 * sin(uv.y * 1400.0);

      // white flash / lightning
      col += uFlash * vec3(0.9, 0.92, 1.0);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `
};

export class PostFX {
  constructor(engine) {
    this.engine = engine;
    const { renderer, scene, camera } = engine;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.film = new ShaderPass(FilmShader);
    this.film.renderToScreen = true;
    this.composer.addPass(this.film);
    engine.composer = this.composer;
  }
  setCamera(camera) {
    this.composer.passes[0].camera = camera;
  }
  update(dt, time, dread, flash) {
    const u = this.film.uniforms;
    u.uTime.value = time;
    u.uDread.value = dread;
    u.uFlash.value = flash;
    u.uAspect.value = this.engine.camera.aspect;
  }
  setEnabled(v) {
    this.engine.postEnabled = v;
    this.film.enabled = v;
  }
  resize() { this.composer.setSize(window.innerWidth, window.innerHeight); }
}
