import * as THREE from 'three';
import { getMaterial, photoTexture } from './materials.js';

/* ------------------------------------------------------------------ */
/*  procedural signage                                                 */
/* ------------------------------------------------------------------ */
export function signTexture(text, opts = {}) {
  const w = opts.w || 256, h = opts.h || 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = opts.bg || '#171410';
  ctx.fillRect(0, 0, w, h);
  if (opts.border !== false) {
    ctx.strokeStyle = opts.borderColor || 'rgba(190,175,140,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  }
  ctx.fillStyle = opts.fg || '#c9bfa8';
  ctx.font = `${opts.weight || 400} ${opts.size || Math.floor(h * 0.45)}px ${opts.font || 'Georgia, serif'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + (opts.dy || 0));
  if (opts.grime !== false) {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, Math.random() * 20, Math.random() * 6);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function plate(kit, pos, size, texture, opts = {}) {
  const geo = new THREE.PlaneGeometry(size.x, size.y);
  const mat = new THREE.MeshStandardMaterial({
    map: texture, roughness: 0.7, metalness: 0.05,
    emissive: new THREE.Color(opts.emissive || 0x000000), emissiveIntensity: opts.emissiveIntensity ?? 0
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos.x, pos.y, pos.z);
  m.rotation.y = opts.yaw || 0;
  if (opts.rotX) m.rotation.x = opts.rotX;
  m.castShadow = false;
  m.receiveShadow = true;
  kit.root.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
/*  DOORS                                                              */
/* ------------------------------------------------------------------ */
export class Door {
  /**
   * @param {BuildKit} kit
   * @param cfg { x,y,z: hinge position (bottom centre), width, height, yaw, hinge:'left'|'right',
   *              number, material, locked, keyId, openAngle }
   */
  constructor(kit, cfg) {
    this.kit = kit;
    this.physics = kit.physics;
    this.width = cfg.width ?? 0.98;
    this.height = cfg.height ?? 2.06;
    this.thickness = 0.06;
    this.number = cfg.number ?? null;
    this.name = cfg.name || (cfg.number ? `Apartment ${cfg.number}` : 'Door');
    this.locked = !!cfg.locked;
    this.keyId = cfg.keyId || null;
    this.lockText = cfg.lockText || 'Locked.';
    this.openAngle = cfg.openAngle ?? Math.PI * 0.62;
    this.hingeRight = cfg.hinge === 'right';
    this.isOpen = false;
    this.angle = 0;
    this.target = 0;
    this.speed = 3.4;
    this.disabled = false;
    this.tags = new Set(cfg.tags || []);
    this.onUse = null;
    this.onStateChange = null;
    this.creak = cfg.creak ?? true;

    const matName = cfg.material || 'door';
    this.group = new THREE.Group();
    this.group.position.set(cfg.x, cfg.y, cfg.z);
    this.group.rotation.y = cfg.yaw || 0;
    kit.root.add(this.group);

    const dir = this.hingeRight ? -1 : 1;
    this.dir = dir;

    // panel
    const panelGeo = new THREE.BoxGeometry(this.width, this.height, this.thickness);
    const panelMat = getMaterial(matName, kit.aniso);
    this.panel = new THREE.Mesh(panelGeo, panelMat);
    this.panel.position.set((dir * this.width) / 2, this.height / 2, 0);
    this.panel.castShadow = true;
    this.panel.receiveShadow = true;
    this.group.add(this.panel);

    // inset panels (visual detail)
    const insetMat = getMaterial('woodDark', kit.aniso);
    for (const [py, ph] of [[0.62, 0.62], [1.5, 0.78]]) {
      const g = new THREE.BoxGeometry(this.width * 0.66, ph, 0.012);
      const m = new THREE.Mesh(g, insetMat);
      m.position.set((dir * this.width) / 2, py, this.thickness / 2 + 0.007);
      this.group.add(m);
    }

    // handle
    const handleMat = getMaterial('brass', kit.aniso);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 8), handleMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(dir * (this.width - 0.12), 1.02, 0.06);
    this.group.add(handle);
    const escutcheon = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), handleMat);
    escutcheon.rotation.x = Math.PI / 2;
    escutcheon.position.set(dir * (this.width - 0.12), 1.02, 0.03);
    this.group.add(escutcheon);

    // number plate on both faces
    if (cfg.number) {
      const tex = signTexture(String(cfg.number), {
        w: 128, h: 160, size: 84, fg: '#d8cdb4', bg: '#1a1712',
        borderColor: 'rgba(216,205,180,0.5)', font: 'Georgia, serif'
      });
      for (const side of [1, -1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.17), new THREE.MeshStandardMaterial({
          map: tex, roughness: 0.55, metalness: 0.35, emissive: new THREE.Color(0x241a0a), emissiveIntensity: 0.4
        }));
        p.position.set((dir * this.width) / 2, 1.52, side * (this.thickness / 2 + 0.006));
        p.rotation.y = side === 1 ? 0 : Math.PI;
        this.group.add(p);
      }
    }

    // physics
    this.group.updateWorldMatrix(true, true);
    const bodyPos = new THREE.Vector3();
    this.panel.getWorldPosition(bodyPos);
    this.body = this.physics.addKinematic(bodyPos, { x: this.width / 2, y: this.height / 2, z: this.thickness / 2 + 0.02 }, 0);
    this._syncCollider();
  }

  _syncCollider() {
    if (!this.body || !this.body.body) return;
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    this.panel.getWorldPosition(p);
    this.panel.getWorldQuaternion(q);
    this.body.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
    this.body.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }

  setColliderEnabled(v) {
    if (this.body?.collider) this.body.collider.setEnabled(v);
  }

  open(animate = true) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.target = (this.hingeRight ? -1 : 1) * this.openAngle;
    this.setColliderEnabled(false);
    this.onStateChange?.(true);
  }

  close(animate = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.target = 0;
    this.setColliderEnabled(true);
    this.onStateChange?.(false);
  }

  toggle() { this.isOpen ? this.close() : this.open(); }

  update(dt) {
    const diff = this.target - this.angle;
    if (Math.abs(diff) > 0.0005) {
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * this.speed * 1.6);
      this.angle += step;
      this.group.rotation.y = this.initialYaw + this.angle;
      this._syncCollider();
    }
  }

  get currentAngle() { return this.angle; }
}

/** Build the static frame around a doorway opening, then the door itself. */
export function doorway(kit, cfg) {
  const { x, z, y, yaw = 0, width = 0.98, height = 2.06, mat = 'woodDark' } = cfg;
  const t = 0.16;
  const postW = 0.1;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const off = (dx, dz) => ({ x: x + dx * c - dz * s, z: z + dx * s + dz * c });

  const sideA = off(-(width / 2 + postW / 2), 0);
  const sideB = off((width / 2 + postW / 2), 0);
  kit.box({ x: sideA.x, y: y + height / 2, z: sideA.z }, { x: postW, y: height, z: t + 0.03 }, mat, { yaw, collider: false });
  kit.box({ x: sideB.x, y: y + height / 2, z: sideB.z }, { x: postW, y: height, z: t + 0.03 }, mat, { yaw, collider: false });
  kit.box({ x, y: y + height + 0.05, z }, { x: width + postW * 2, y: 0.1, z: t + 0.03 }, mat, { yaw, collider: false });

  const hinge = cfg.hinge === 'right';
  const hingePos = hinge
    ? off(width / 2, 0)
    : off(-width / 2, 0);

  const door = new Door(kit, {
    x: hingePos.x, y, z: hingePos.z, yaw,
    width, height, hinge: hinge ? 'right' : 'left',
    number: cfg.number, material: cfg.material || 'door',
    locked: cfg.locked, keyId: cfg.keyId, lockText: cfg.lockText, tags: cfg.tags
  });
  door.initialYaw = yaw;
  door.baseYaw = yaw;
  door.axis = yaw;
  // panel is built along local +X; rotate so it faces correctly through the wall
  return door;
}

/* ------------------------------------------------------------------ */
/*  FURNITURE                                                          */
/* ------------------------------------------------------------------ */
const woodMat = (kit) => getMaterial('wood', kit.aniso);

export function table(kit, x, y, z, w = 1.1, d = 0.7, h = 0.76, yaw = 0) {
  const g = new THREE.Group();
  const m = woodMat(kit);
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), m);
  top.position.set(0, h, 0); g.add(top);
  const legs = [[-w / 2 + 0.07, -d / 2 + 0.07], [w / 2 - 0.07, -d / 2 + 0.07], [-w / 2 + 0.07, d / 2 - 0.07], [w / 2 - 0.07, d / 2 - 0.07]];
  for (const [lx, lz] of legs) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), m);
    leg.position.set(lx, h / 2, lz); g.add(leg);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + h / 2, z }, { x: w / 2, y: h / 2, z: d / 2 }, yaw);
  return g;
}

export function chair(kit, x, y, z, yaw = 0, matName = 'wood') {
  const g = new THREE.Group();
  const m = getMaterial(matName, kit.aniso);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.44), m);
  seat.position.y = 0.45; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.05), m);
  back.position.set(0, 0.7, -0.2); g.add(back);
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.45, 0.045), m);
    leg.position.set(lx, 0.22, lz); g.add(leg);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.4, z }, { x: 0.23, y: 0.4, z: 0.23 }, yaw);
  return g;
}

export function sofa(kit, x, y, z, w = 1.9, yaw = 0, matName = 'fabric') {
  const g = new THREE.Group();
  const m = getMaterial(matName, kit.aniso);
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, 0.82), m);
  base.position.y = 0.3; g.add(base);
  const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.52, 0.16), m);
  back.position.set(0, 0.68, -0.33); g.add(back);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.82), m);
    arm.position.set((side * (w - 0.16)) / 2, 0.58, 0); g.add(arm);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.4, z }, { x: w / 2, y: 0.4, z: 0.42 }, yaw);
  return g;
}

export function bed(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 2.0), getMaterial('woodDark', kit.aniso));
  frame.position.y = 0.25; g.add(frame);
  const mat = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.2, 1.94), getMaterial('fabricG', kit.aniso));
  mat.position.y = 0.5; g.add(mat);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.34), getMaterial('paperMat', kit.aniso));
  pillow.position.set(0, 0.63, -0.72); g.add(pillow);
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.7, 0.08), getMaterial('woodDark', kit.aniso));
  head.position.set(0, 0.55, -1.02); g.add(head);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.35, z }, { x: 0.72, y: 0.35, z: 1.02 }, yaw);
  return g;
}

export function rug(kit, x, y, z, w = 2, d = 1.4, matName = 'fabric') {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), getMaterial(matName, kit.aniso));
  m.position.set(x, y + 0.008, z);
  m.receiveShadow = true;
  kit.root.add(m);
  return m;
}

export function shelf(kit, x, y, z, w = 1.0, h = 1.8, d = 0.32, yaw = 0, matName = 'woodDark') {
  const g = new THREE.Group();
  const m = getMaterial(matName, kit.aniso);
  const sides = [-1, 1];
  for (const s of sides) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, d), m);
    p.position.set((s * (w - 0.04)) / 2, h / 2, 0); g.add(p);
  }
  const backP = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), m);
  backP.position.set(0, h / 2, -d / 2); g.add(backP);
  const shelves = 4;
  for (let i = 0; i < shelves; i++) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), m);
    sh.position.set(0, (h / (shelves - 1)) * i * 0.94 + 0.1, 0); g.add(sh);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + h / 2, z }, { x: w / 2, y: h / 2, z: d / 2 }, yaw);
  return g;
}

export function cabinet(kit, x, y, z, w = 0.9, h = 1.0, d = 0.5, yaw = 0) {
  return shelf(kit, x, y, z, w, h, d, yaw, 'wood');
}

export function drawers(kit, x, y, z, w = 0.7, h = 0.9, d = 0.45, yaw = 0) {
  const g = new THREE.Group();
  const m = getMaterial('wood', kit.aniso);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  body.position.y = h / 2; g.add(body);
  const handleMat = getMaterial('brass', kit.aniso);
  for (let i = 0; i < 3; i++) {
    const face = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h / 3 - 0.05, 0.02), getMaterial('woodDark', kit.aniso));
    face.position.set(0, h / 6 + i * (h / 3), d / 2 + 0.01); g.add(face);
    const hh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), handleMat);
    hh.rotation.z = Math.PI / 2;
    hh.position.set(0, h / 6 + i * (h / 3), d / 2 + 0.04); g.add(hh);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + h / 2, z }, { x: w / 2, y: h / 2, z: d / 2 }, yaw);
  return g;
}

export function pictureFrame(kit, x, y, z, yaw = 0, photoKind = 0, size = 0.5, frameMat = 'woodDark') {
  const g = new THREE.Group();
  const fr = new THREE.Mesh(new THREE.BoxGeometry(size + 0.08, size * 0.78 + 0.08, 0.035), getMaterial(frameMat, kit.aniso));
  g.add(fr);
  const tex = photoTexture(photoKind);
  const img = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size * 0.78),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
  );
  img.position.z = 0.021; g.add(img);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  return g;
}

export function ceilingLampCord(kit, x, y, z) { /* decorative */
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 4), getMaterial('black', kit.aniso));
  cord.position.set(x, y + 0.2, z);
  kit.root.add(cord);
}

export function plantPot(kit, x, y, z) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.26, 10), getMaterial('rust', kit.aniso));
  pot.position.y = 0.13; g.add(pot);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f3a24, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 5), leafMat);
    leaf.position.set(Math.cos(i) * 0.08, 0.45, Math.sin(i) * 0.08);
    leaf.rotation.set(Math.cos(i) * 0.5, i, Math.sin(i) * 0.5);
    g.add(leaf);
  }
  g.position.set(x, y, z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  kit.root.add(g);
  return g;
}

export function cardboardBoxes(kit, x, y, z, count = 3, seed = 1) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const m = getMaterial('paperMat', kit.aniso);
  const grp = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const w = 0.34 + rnd() * 0.2, h = 0.28 + rnd() * 0.18, d = 0.3 + rnd() * 0.2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set((rnd() - 0.5) * 0.5, h / 2 + (i > 1 ? 0.3 : 0), (rnd() - 0.5) * 0.5);
    b.rotation.y = rnd() * 0.7;
    b.castShadow = true; b.receiveShadow = true;
    grp.add(b);
  }
  grp.position.set(x, y, z);
  kit.root.add(grp);
  kit.physics.addBox({ x, y: y + 0.3, z }, { x: 0.42, y: 0.3, z: 0.4 }, 0);
  return grp;
}

export function pipes(kit, x, y, z, length, axis = 'y', yaw = 0) {
  const m = getMaterial('rust', kit.aniso);
  const geo = axis === 'y' ? new THREE.CylinderGeometry(0.055, 0.055, length, 8)
    : new THREE.CylinderGeometry(0.055, 0.055, length, 8);
  const p = new THREE.Mesh(geo, m);
  if (axis === 'z') p.rotation.x = Math.PI / 2;
  if (axis === 'x') p.rotation.z = Math.PI / 2;
  p.position.set(x, y, z); p.rotation.y = yaw;
  p.castShadow = true;
  kit.root.add(p);
  return p;
}

export function washingMachine(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.6), getMaterial('rust', kit.aniso));
  body.position.y = 0.425; g.add(body);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 16), getMaterial('darkMetal', kit.aniso));
  drum.rotation.x = Math.PI / 2; drum.position.set(0, 0.45, 0.31); g.add(drum);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.03), getMaterial('metal', kit.aniso));
  panel.position.set(0, 0.82, 0.3); g.add(panel);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.43, z }, { x: 0.31, y: 0.43, z: 0.3 }, yaw);
  return g;
}

export function mailboxes(kit, x, y, z, yaw = 0, rows = 6) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.22), getMaterial('metal', kit.aniso));
  body.position.y = 1.3; g.add(body);
  const slotMat = getMaterial('darkMetal', kit.aniso);
  const labelTex = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < 2; j++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.02), slotMat);
      s.position.set(-0.32 + j * 0.64, 1.72 - i * 0.3, 0.12);
      g.add(s);
      const t = signTexture(String(i * 2 + j + 1), { w: 64, h: 32, size: 22, grime: false });
      labelTex.push(t);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }));
      pl.position.set(-0.32 + j * 0.64, 1.62 - i * 0.3, 0.135);
      g.add(pl);
    }
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 1.35, z }, { x: 0.66, y: 0.6, z: 0.12 }, yaw);
  return g;
}

export function desk(kit, x, y, z, w = 1.8, d = 0.8, yaw = 0) {
  const g = table(kit, x, y, z, w, d, 0.78, yaw);
  const front = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.05), getMaterial('woodDark', kit.aniso));
  front.position.set(0, 0.35, d / 2 - 0.06);
  g.add(front);
  return g;
}

export function phone(kit, x, y, z, yaw = 0, color = 0x2b2723) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.24), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  base.position.y = 0.035; g.add(base);
  const handset = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.26), new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  handset.position.y = 0.09; g.add(handset);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 16), getMaterial('brass', kit.aniso));
  dial.rotation.x = Math.PI / 2; dial.position.set(0, 0.045, 0.09); g.add(dial);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  kit.root.add(g);
  return g;
}

export function tv(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.5), getMaterial('woodDark', kit.aniso));
  body.position.y = 0.32; g.add(body);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.34), new THREE.MeshStandardMaterial({
    color: 0x0b0f0d, roughness: 0.18, metalness: 0.4, emissive: new THREE.Color(0x0d1a14), emissiveIntensity: 0.7
  }));
  screen.position.set(0, 0.34, 0.256); g.add(screen);
  for (const sx of [-0.2, 0.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), getMaterial('woodDark', kit.aniso));
    leg.position.set(sx, 0.05, 0); g.add(leg);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  g.userData.screen = screen;
  kit.physics.addBox({ x, y: y + 0.3, z }, { x: 0.31, y: 0.28, z: 0.25 }, yaw);
  return g;
}

export function fridge(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 0.68), new THREE.MeshStandardMaterial({ color: 0x9a9a8e, roughness: 0.5, metalness: 0.25 }));
  body.position.y = 0.85; g.add(body);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), getMaterial('metal', kit.aniso));
  handle.position.set(0.29, 1.1, 0.35); g.add(handle);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.85, z }, { x: 0.35, y: 0.85, z: 0.34 }, yaw);
  return g;
}

export function stove(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.88, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a877c, roughness: 0.6, metalness: 0.2 }));
  body.position.y = 0.44; g.add(body);
  for (const [dx, dz] of [[-0.15, -0.13], [0.15, -0.13], [-0.15, 0.13], [0.15, 0.13]]) {
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12), getMaterial('darkMetal', kit.aniso));
    burner.position.set(dx, 0.89, dz); g.add(burner);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.44, z }, { x: 0.33, y: 0.44, z: 0.3 }, yaw);
  return g;
}

export function sink(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const basin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.45), new THREE.MeshStandardMaterial({ color: 0xa8a79c, roughness: 0.35, metalness: 0.15 }));
  basin.position.y = 0.85; g.add(basin);
  const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.25, 6), getMaterial('metal', kit.aniso));
  faucet.position.set(0, 1.05, -0.14); g.add(faucet);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.45), getMaterial('wood', kit.aniso));
  cab.position.y = 0.4; g.add(cab);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.5, z }, { x: 0.3, y: 0.5, z: 0.23 }, yaw);
  return g;
}

export function bathtub(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 0.72), new THREE.MeshStandardMaterial({ color: 0xb4b2a4, roughness: 0.3 }));
  tub.position.y = 0.28; g.add(tub);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.55), new THREE.MeshStandardMaterial({ color: 0x6d6a5c, roughness: 0.4 }));
  inner.position.y = 0.36; g.add(inner);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.28, z }, { x: 0.8, y: 0.28, z: 0.36 }, yaw);
  return g;
}

export function toilet(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xaeaca0, roughness: 0.35 });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.4, 12), m);
  bowl.position.y = 0.2; g.add(bowl);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.18), m);
  tank.position.set(0, 0.62, -0.2); g.add(tank);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  kit.physics.addBox({ x, y: y + 0.3, z }, { x: 0.22, y: 0.3, z: 0.28 }, yaw);
  return g;
}

export function mirrorPanel(kit, x, y, z, w = 0.7, h = 0.9, yaw = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), getMaterial('mirror', kit.aniso));
  m.position.set(x, y, z); m.rotation.y = yaw;
  kit.root.add(m);
  return m;
}

export function windowPane(kit, x, y, z, w = 1.2, h = 1.3, yaw = 0) {
  const frameMat = getMaterial('woodDark', kit.aniso);
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), getMaterial('glass', kit.aniso));
  g.add(glass);
  for (const [px, py, sw, sh] of [[0, h / 2, w + 0.1, 0.08], [0, -h / 2, w + 0.1, 0.08], [-w / 2, 0, 0.08, h], [w / 2, 0, 0.08, h], [0, 0, 0.05, h], [0, 0, w, 0.05]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.06), frameMat);
    bar.position.set(px, py, 0.02); g.add(bar);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  kit.root.add(g);
  return g;
}

export function crowbarModel(kit, x, y, z, yaw = 0, rotZ = 0) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x8a2b1e, roughness: 0.55, metalness: 0.4 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), m);
  shaft.position.y = 0.31; g.add(shaft);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.017, 6, 10, Math.PI * 1.1), m);
  hook.position.set(0.03, 0.62, 0); hook.rotation.z = -0.5; g.add(hook);
  g.position.set(x, y, z); g.rotation.set(0, yaw, rotZ);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  kit.root.add(g);
  return g;
}

export function keysModel(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const m = getMaterial('brass', kit.aniso);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 12), m);
  ring.rotation.x = Math.PI / 2; g.add(ring);
  for (let i = 0; i < 2; i++) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.005, 0.09), m);
    k.position.set(Math.cos(i * 2) * 0.03, 0, Math.sin(i * 2) * 0.03 + 0.04);
    k.rotation.y = i * 1.2;
    g.add(k);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  kit.root.add(g);
  return g;
}

export function cassetteModel(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.7 }));
  g.add(body);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0xcbbf9e, roughness: 0.9 }));
  label.rotation.x = -Math.PI / 2; label.position.y = 0.016; g.add(label);
  for (const dx of [-0.04, 0.04]) {
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 8), new THREE.MeshStandardMaterial({ color: 0x2e2a24 }));
    reel.position.set(dx, 0.017, 0); g.add(reel);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  kit.root.add(g);
  return g;
}

export function cassettePlayerModel(kit, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.24), new THREE.MeshStandardMaterial({ color: 0x24211c, roughness: 0.7, metalness: 0.2 }));
  g.add(body);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.07), new THREE.MeshStandardMaterial({ color: 0x0d0c0a, roughness: 0.3, metalness: 0.5 }));
  win.rotation.x = -Math.PI / 2; win.position.set(-0.06, 0.047, 0); g.add(win);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.03), new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.6 }));
    btn.position.set(0.08 + i * 0.045, 0.05, 0.05); g.add(btn);
  }
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  kit.root.add(g);
  return g;
}

export function threadBareBulb(kit, x, y, z) {
  const g = new THREE.Group();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), getMaterial('black', kit.aniso));
  cord.position.y = 0.25; g.add(cord);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }));
  g.add(bulb);
  g.position.set(x, y, z);
  kit.root.add(g);
  return g;
}
