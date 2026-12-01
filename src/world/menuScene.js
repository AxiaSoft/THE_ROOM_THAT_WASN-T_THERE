import * as THREE from 'three';
import { getMaterial } from './materials.js';
import { signTexture } from './props.js';

/**
 * The 3D title screen: an abandoned corridor with apartment 19 waiting at the
 * far end. Rendered live behind the menu with a slow dolly and dust.
 */
export class MenuScene {
  constructor(engine) {
    this.engine = engine;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04050a);
    this.scene.fog = new THREE.FogExp2(0x04050a, 0.038);
    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.05, 60);
    this.camera.position.set(0, 1.62, 1.5);
    this.time = 0;
    this.lights = [];
    this.build();
  }

  build() {
    const S = this.scene;
    const x0 = -1.7, x1 = 1.7, z0 = -16, z1 = 3;
    const H = 3.0;

    const floorMat = getMaterial('woodFloor', 4);
    const wallMat = getMaterial('wallpaper', 4);
    const ceilMat = getMaterial('ceiling', 4);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.2, z1 - z0), floorMat);
    floor.position.set(0, -0.1, (z0 + z1) / 2);
    floor.receiveShadow = true;
    S.add(floor);

    const ceil = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.2, z1 - z0), ceilMat);
    ceil.position.set(0, H, (z0 + z1) / 2);
    S.add(ceil);

    for (const sx of [x0, x1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.16, H, z1 - z0), wallMat);
      wall.position.set(sx, H / 2, (z0 + z1) / 2);
      wall.receiveShadow = true;
      S.add(wall);
    }

    // far wall with door 19
    const far = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, H, 0.2), wallMat);
    far.position.set(0, H / 2, z0);
    S.add(far);

    // door 19 — hinged at its left edge so it can breathe open
    const doorMat = getMaterial('door19', 4);
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-0.5, 1.05, z0 + 0.16);
    S.add(this.doorPivot);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), doorMat);
    door.position.set(0.5, 0, 0);
    this.doorPivot.add(door);
    const plateTex = signTexture('19', { w: 128, h: 160, size: 96, fg: '#efe3c6', bg: '#171410' });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.24), new THREE.MeshStandardMaterial({
      map: plateTex, roughness: 0.5, metalness: 0.3, emissive: new THREE.Color(0x8a6423), emissiveIntensity: 1.7
    }));
    plate.position.set(0.5, 0.5, 0.045);
    this.doorPivot.add(plate);

    // handle
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), getMaterial('brass', 4));
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.9, 0, 0.06);
    this.doorPivot.add(handle);

    // light spilling under door 19
    const under = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.5), new THREE.MeshBasicMaterial({
      color: 0xffb46a, transparent: true, opacity: 0.5
    }));
    under.rotation.x = -Math.PI / 2;
    under.position.set(0, 0.012, z0 + 0.75);
    S.add(under);

    // other doors along the corridor
    const doorTex = signTexture('12', { w: 128, h: 160, size: 82, fg: '#c9bda2' });
    for (const [side, zz, num] of [[x0, -3.5, '11'], [x1, -6.0, '12'], [x0, -9.0, '14'], [x1, -11.0, '17']]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.06, 0.98), doorMat);
      d.position.set(side + (side < 0 ? 0.1 : -0.1), 1.03, zz);
      S.add(d);
      const t = num === '12' ? doorTex : signTexture(num, { w: 128, h: 160, size: 82, fg: '#c9bda2' });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.17), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
      p.position.set(side + (side < 0 ? 0.055 : -0.055), 1.5, zz);
      p.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      S.add(p);
    }

    // lights: warm, unstable
    const ambient = new THREE.AmbientLight(0x38445c, 1.5);
    S.add(ambient);

    for (const [z, intensity, color] of [[1.0, 5.5, 0xffcf9a], [-5.5, 3.2, 0xffc890], [-11.0, 2.2, 0xffd0a0]]) {
      const l = new THREE.PointLight(color, intensity, 9, 2);
      l.position.set(0, 2.55, z);
      S.add(l);
      this.lights.push({ light: l, base: intensity, phase: Math.random() * 10 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color }));
      bulb.position.set(0, 2.55, z);
      S.add(bulb);
    }
    const doorGlow = new THREE.PointLight(0xff9a4a, 14, 8, 2);
    doorGlow.position.set(0, 0.5, z0 + 0.9);
    S.add(doorGlow);
    this.lights.push({ light: doorGlow, base: 6, phase: 2.1 });

    // dust motes
    const count = 700;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 3.2;
      pos[i * 3 + 1] = Math.random() * 2.9;
      pos[i * 3 + 2] = z0 + Math.random() * (z1 - z0);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dustCanvas = document.createElement('canvas');
    dustCanvas.width = dustCanvas.height = 32;
    const dctx = dustCanvas.getContext('2d');
    const grad = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,245,225,0.9)');
    grad.addColorStop(1, 'rgba(255,245,225,0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 32, 32);
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xd8cdb4, size: 0.022, map: new THREE.CanvasTexture(dustCanvas),
      transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    S.add(this.dust);
    this.dustGeo = geo;
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    // slow dolly with a nervous sway
    this.camera.position.z = -8.6 + Math.sin(t * 0.07) * 1.2;
    this.camera.position.y = 1.62 + Math.sin(t * 0.11) * 0.02;
    this.camera.position.x = Math.sin(t * 0.21) * 0.09;
    this.camera.rotation.y = Math.sin(t * 0.13) * 0.018;
    this.camera.rotation.x = Math.sin(t * 0.17) * 0.008 - 0.01;

    // door 19 swings loose, a hand's width at a time
    if (this.doorPivot) this.doorPivot.rotation.y = -0.055 - 0.075 * (0.5 + 0.5 * Math.sin(t * 0.23 + 1.1));

    for (const l of this.lights) {
      const n = Math.sin(t * 6.3 + l.phase) * Math.sin(t * 1.7 + l.phase * 2);
      l.light.intensity = l.base * (0.82 + 0.18 * n) * (Math.sin(t * 0.41 + l.phase) > 0.995 ? 0.2 : 1);
    }

    // drifting dust
    const arr = this.dustGeo.attributes.position.array;
    for (let i = 1; i < arr.length; i += 3) {
      arr[i] -= dt * 0.035;
      if (arr[i] < 0) arr[i] = 2.9;
    }
    this.dustGeo.attributes.position.needsUpdate = true;
  }
}
