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

/* ------------------------------------------------------------------ */
/*  FUSE BOX                                                           */
/* ------------------------------------------------------------------ */

/**
 * The basement fuse box.
 *
 * It used to be one rust cube with a plain metal slab for a door and a small
 * "POWER" plate above it. Under the flashlight — the only light down there
 * before the power comes back — the slab blew out to a blank white rectangle,
 * so it read as a glowing box with no socket, no hinge and nothing to aim at,
 * and plenty of players walked past it.
 *
 * This is a proper box: a rust case, a hinged door that swings open, a dark
 * interior with a visible empty socket (and a fuse sitting in it once power is
 * restored), lettering on the door, and a dull indicator lamp so it reads as
 * *the* electrical thing in a dark room. Materials are deliberately rough and
 * dark so the flashlight cannot wash it out.
 */
export function fuseBox(kit, pos, yaw = 0) {
  const g = new THREE.Group();
  g.position.set(pos.x, pos.y, pos.z);
  g.rotation.y = yaw;
  kit.root.add(g);

  /* A rust-tinted case, knocked well back from white: the flashlight is bright
     and this box is read at arm's length, so the stock texture blows out to a
     featureless hot blob exactly when you are close enough to see the socket. */
  const caseMat = new THREE.MeshStandardMaterial({
    map: getMaterial('rust', kit.aniso).map,
    color: 0x6a5a4c, roughness: 0.92, metalness: 0.18
  });
  const darkMat = getMaterial('darkMetal', kit.aniso);
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x4a4c4e, roughness: 0.55, metalness: 0.55 });

  // case
  const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.76, 0.2), caseMat);
  caseMesh.position.set(0, 0.38, 0);
  caseMesh.castShadow = true;
  caseMesh.receiveShadow = true;
  g.add(caseMesh);

  // recessed dark interior, so the open box reads as a hole, not a panel
  const backing = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.95, metalness: 0.1 }));
  backing.position.set(0, 0.38, 0.085);
  g.add(backing);

  /* The socket: a dark ceramic collar with a black hole, right where the fuse
     goes. Plain brass looked like a lamp bulb under the flashlight — polished
     metal at this range just blows out — so it is dull and rough instead. */
  const socketRing = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 14),
    new THREE.MeshStandardMaterial({ color: 0x4a4235, roughness: 0.9, metalness: 0.15 }));
  socketRing.rotation.x = Math.PI / 2;
  socketRing.position.set(0, 0.34, 0.1);
  g.add(socketRing);

  const socketHole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 14),
    new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, metalness: 0 }));
  socketHole.rotation.x = Math.PI / 2;
  socketHole.position.set(0, 0.34, 0.105);
  g.add(socketHole);

  /* a seated fuse, hidden until the power is restored. Its axis runs into the
     box (local +z), so it has to sit *behind* the socket face — a cylinder
     centred further out than its own half-length just floats in the room. */
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12),
    new THREE.MeshStandardMaterial({ color: 0x9c9182, roughness: 0.85, metalness: 0.0 }));
  fuse.rotation.x = Math.PI / 2;
  fuse.position.set(0, 0.34, 0.045);
  fuse.visible = false;
  g.add(fuse);

  // two rows of dead breaker switches — detail that survives the flashlight
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 3; i++) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.03), darkMat);
      sw.position.set(-0.12 + i * 0.12, 0.56 + row * 0.09, 0.1);
      g.add(sw);
    }
  }

  // the door sits on a hinge at the left edge and swings outward
  const hinge = new THREE.Group();
  hinge.position.set(-0.27, 0.38, 0.1);
  g.add(hinge);

  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.68, 0.025), metalMat);
  doorMesh.position.set(0.25, 0, 0);
  doorMesh.castShadow = true;
  doorMesh.receiveShadow = true;
  hinge.add(doorMesh);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.035), getMaterial('brass', kit.aniso));
  handle.position.set(0.44, 0, 0.028);
  doorMesh.add(handle);

  // lettering on the door (painted, not emissive — it must not glow)
  const face = signTexture('FUSE', {
    w: 128, h: 48, size: 30, fg: '#8d1f16', bg: '#2b2a27', borderColor: 'rgba(0,0,0,0)'
  });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshStandardMaterial({
    map: face, roughness: 0.85, metalness: 0.05
  }));
  label.position.set(0.25, 0.16, 0.014);
  hinge.add(label);

  /* The basement is pitch dark until the power comes back, and the fuse box is
     the one thing in it that has any juice. A small red lamp plus a weak point
     light makes it a pinprick you can actually spot from the stairwell instead
     of a grey rectangle you walk past. */
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0x3a1410, emissive: new THREE.Color(0xc2301c), emissiveIntensity: 1.6,
    roughness: 0.5, metalness: 0
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), lampMat);
  lamp.position.set(0.25, 0.29, 0.018);
  hinge.add(lamp);

  /* The beacon light sits out in front of the box, not inside it: mounted on
     the socket it lit the interior to a white ring and you could not read the
     thing you were standing in front of. From out here it throws the wall and
     the open door instead — which is what you see from across the room. */
  const glow = new THREE.PointLight(0xff5a38, 1.1, 3.4, 2);
  glow.position.set(0.0, 0.3, 0.34);
  g.add(glow);
  glow.userData.baseIntensity = 1.1;

  let powered = false;
  let t = 0;

  return {
    group: g,
    /** everything a raycast can hit; the whole thing is one interactable */
    parts: [caseMesh, socketRing, socketHole, fuse, doorMesh, handle, lamp],
    hinge,
    lampMat,
    fuse,
    get powered() { return powered; },
    /** the door hangs open; 0 is shut, ~1.15 rad is wide open */
    setOpen(open) { hinge.rotation.y = open ? -1.15 : 0; },
    setPowered(on) {
      powered = !!on;
      fuse.visible = powered;
      lampMat.emissive.setHex(powered ? 0x3fa85a : 0xc2301c);
      glow.color.setHex(powered ? 0x58d07a : 0xff5a38);
    },
    /** slow pulse, so the beacon is not mistaken for a texture artefact */
    tick(dt) {
      t += dt;
      glow.intensity = glow.userData.baseIntensity * (0.78 + 0.22 * Math.sin(t * 2.1));
    }
  };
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
    /* Which way the leaf swings out of its frame. +1/-1 is picked at build
       time by `chooseSwing()` so the door never opens through a wall. */
    this.swingSign = cfg.swing === 'in' ? -1 : 1;
    this.hingeRight = cfg.hinge === 'right';
    this.isOpen = false;
    this.angle = 0;
    this.target = 0;
    this.speed = 2.9;
    /* A door that swings into the space the player is standing in has to be
       allowed to finish its arc; see the nudge logic in Building.update(). */
    this.holdsForActor = cfg.holdsForActor !== false;
    this.holdTime = 0;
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

  /** local-space direction of the leaf: +1 hangs to the left of the hinge */
  get leafDir() { return this.hingeRight ? -1 : 1; }

  /**
   * World position of the leading edge of the leaf at an arbitrary swing
   * offset, in metres. Used to keep the door out of the walls.
   */
  leafTip(extraAngle, out = { x: 0, z: 0 }) {
    const yaw = this.initialYaw + this.angle + extraAngle;
    const lx = this.leafDir * this.width;
    out.x = this.group.position.x + lx * Math.cos(yaw);
    out.z = this.group.position.z - lx * Math.sin(yaw);
    return out;
  }

  open(animate = true) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.target = this.swingSign * this.openAngle;
    this.holdTime = 0;
    this.setColliderEnabled(false);
    this.onStateChange?.(true);
  }

  close(animate = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.target = 0;
    this.holdTime = 0;
    this.setColliderEnabled(true);
    this.onStateChange?.(false);
  }

  toggle() { this.isOpen ? this.close() : this.open(); }

  update(dt) {
    const diff = this.target - this.angle;
    if (Math.abs(diff) <= 0.0005) return;

    /* A leaf that swings open has to be free to finish its arc, but it must not
       sweep through the player either. The door body is kinematic and so is the
       character controller, and Rapier does not push one kinematic body with
       another — so the nudge is done here, in the same plane the leaf sweeps
       through. Never while the door is shutting. */
    const opening = Math.abs(this.target) > Math.abs(this.angle);
    if (opening && this.holdsForActor) {
      const actor = this.kit.physics.game?.player ?? null;
      if (actor?.position && this._shoveActorOut(actor, diff, dt)) this.holdTime = 0;
    }

    const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * this.speed);
    this.angle += step;
    this.group.rotation.y = this.initialYaw + this.angle;
    this._syncCollider();
  }

  /**
   * Keep the player out of the space the leaf is about to sweep. Returns true
   * if they had to be moved.
   */
  _shoveActorOut(actor, diff, dt) {
    const pos = actor.position;
    const { x, z } = this.group.position;
    const reach = this.width + 0.42;
    const dx = pos.x - x;
    const dz = pos.z - z;
    const dist = Math.hypot(dx, dz);
    if (dist > reach || dist < 1e-4) return false;
    /* only bother when the player is standing near the leaf's own height band */
    if (Math.abs(pos.y - this.group.position.y) > this.height) return false;

    /* signed side of the leaf line, and how close the sweep will come */
    const clearance = 0.40;                       // player capsule radius + skin
    const yaw = this.initialYaw + this.angle;
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);   // leaf direction
    const px = -sz, pz = sx;                         // perpendicular
    const side = dx * px + dz * pz;
    const along = Math.abs(dx * sx + dz * sz);
    if (along > this.width + clearance) return false;      // beyond the leaf tip
    if (Math.abs(side) > clearance) return false;   // already clear of the leaf

    /* push them out along the perpendicular, away from the leaf's mid-plane */
    const sign = side >= 0 ? 1 : -1;
    const target = sign * (clearance + 0.02);
    const move = target - side;
    if (Math.abs(move) < 1e-4) return false;
    actor.setPosition({
      x: pos.x + px * move,
      y: pos.y,
      z: pos.z + pz * move
    }, undefined);
    return true;
  }

  /**
   * Would advancing the leaf by `diff` sweep through `pos`? Samples the leaf's
   * leading half only — that is the part that actually sweeps sideways.
   */
  _blocksActor(pos, diff, dt) {
    const { x, z } = this.group.position;
    const stand = Math.hypot(pos.x - x, pos.z - z);
    if (stand > this.width + 1.05) return false;

    const ahead = Math.min(Math.abs(diff), dt * this.speed * 6);
    const tipNow = this.leafTip(0, { x: 0, z: 0 });
    const tipNext = this.leafTip(Math.sign(diff) * ahead, { x: 0, z: 0 });

    // does the player stand between where the edge is and where it is going?
    const seg = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az;
      const len2 = dx * dx + dz * dz || 1e-6;
      let t = ((px - ax) * dx + (pz - az) * dz) / len2;
      t = Math.max(0.12, Math.min(1, t));            // ignore right at the hinge
      const cx = ax + dx * t, cz = az + dz * t;
      return Math.hypot(px - cx, pz - cz);
    };
    const dNow = seg(pos.x, pos.z, x, z, tipNow.x, tipNow.z);
    const dNext = seg(pos.x, pos.z, x, z, tipNext.x, tipNext.z);
    return Math.min(dNow, dNext) < 0.46;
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

  /* The hinge sits on one edge of the opening and the leaf grows from there
     towards the other edge, so it must cover exactly [centre - w/2, centre + w/2].
     Note that `off()` rotates by +yaw in the x/z plane while a THREE.Y rotation
     maps local +X to (cos yaw, -sin yaw) — opposite z sign. Using `off()` here
     pushed the hinge to the wrong end for every door whose yaw was not 0 or pi,
     which slid the leaf a full width along the wall: it hung beside its own
     opening (you could see straight through the gap) and, once open, swept
     through the wall instead of the room. */
  const hinge = cfg.hinge === 'right';
  const leafDir = hinge ? -1 : 1;                  // matches Door#leafDir
  const hingeLocalX = -leafDir * (width / 2);      // hinge at the far edge
  const hingePos = {
    x: x + hingeLocalX * Math.cos(yaw),
    z: z - hingeLocalX * Math.sin(yaw)
  };
  void off;

  const door = new Door(kit, {
    x: hingePos.x, y, z: hingePos.z, yaw,
    width, height, hinge: hinge ? 'right' : 'left',
    number: cfg.number, material: cfg.material || 'door',
    locked: cfg.locked, keyId: cfg.keyId, lockText: cfg.lockText, tags: cfg.tags,
    swing: cfg.swing, holdsForActor: cfg.holdsForActor
  });
  door.initialYaw = yaw;
  door.baseYaw = yaw;
  door.axis = yaw;
  /* the frame above is split across posts/walls, so the leaf's swing is settled
     once the whole building exists — see settleSwings() */
  door.swingSign = 0;
  // panel is built along local +X; rotate so it faces correctly through the wall
  return door;
}

/**
 * Picks, for every door, the swing direction whose arc stays clear of the
 * static colliders.
 *
 * The old code always swung the leaf towards the corridor, which meant an
 * apartment door opened across the corridor and straight into the opposite
 * wall — visually the leaf buried itself in the wallpaper and, worse, closed
 * onto the player standing in front of it. Both directions are swept against
 * the finished physics world here and the free one wins; ties keep the
 * outward swing so doors still open away from the room.
 */
export function settleSwings(physics, doors) {
  const statics = [];
  if (physics.colliderInfo) for (const v of physics.colliderInfo.values()) statics.push(v);

  /**
   * Does the leaf hit anything at swing `angle`? The leaf is a full-height
   * panel, so it is sampled along its width *and* up its height — a bathroom
   * washbasin only fouls the bottom of a door, and sweeping only at chest
   * height used to miss that entirely.
   */
  const blocked = (door, angle, nearby) => {
    const yaw = door.initialYaw + angle;
    const dir = door.leafDir;
    const cx = door.group.position.x;
    const cz = door.group.position.z;
    const base = door.group.position.y;
    for (let i = 1; i <= 8; i++) {
      const lx = dir * door.width * (i / 8);
      const px = cx + lx * Math.cos(yaw);
      const pz = cz - lx * Math.sin(yaw);
      for (const f of [0.06, 0.3, 0.6, 0.9]) {
        if (solidIn(nearby, px, pz, base + door.height * f)) return 1;
      }
    }
    return 0;
  };

  function solidIn(list, px, pz, py) {
    for (const b of list) {
      if (py < b.minY + 0.02 || py > b.maxY - 0.02) continue;
      const dx = px - b.pos.x;
      const dz = pz - b.pos.z;
      const yaw = b.yaw || 0;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < b.half.x - 0.05 && Math.abs(lz) < b.half.z - 0.05) return true;
    }
    return false;
  }

  /**
   * Largest swing angle (radians) the leaf can reach before it bites into
   * geometry. Coarse scan to find the first blocked step, then bisect for the
   * boundary so the leaf stops flush against the wall instead of either
   * clipping through it or hanging oddly far from it.
   */
  const reach = (door, sign, nearby) => {
    const A = Math.abs(door.openAngle);
    const STEP = 0.04;
    let clear = 0;
    let hit = Infinity;
    for (let a = STEP; a <= A + 1e-6; a += STEP) {
      if (blocked(door, sign * a, nearby)) { hit = a; break; }
      clear = a;
    }
    if (hit === Infinity) return Infinity;
    let lo = clear, hi = hit;
    for (let k = 0; k < 10; k++) {
      const mid = (lo + hi) / 2;
      if (blocked(door, sign * mid, nearby)) hi = mid; else lo = mid;
    }
    return lo;
  };

  for (const door of doors) {
    /* only boxes within the swing's neighbourhood can matter */
    const R = door.width + 1.2;
    const base = door.group.position.y;
    const nearby = statics.filter((b) =>
      Math.abs(b.pos.x - door.group.position.x) < R + b.half.x &&
      Math.abs(b.pos.z - door.group.position.z) < R + b.half.z &&
      b.maxY > base + 0.05 && b.minY < base + door.height - 0.05);

    const back = door.hingeRight ? -1 : 1;   // legacy default: swing towards the hallway
    const fwd = -back;
    const reachBack = reach(door, back, nearby);
    const reachFwd = reach(door, fwd, nearby);

    let swing;
    if (reachFwd === Infinity && reachBack === Infinity) swing = back;   // clear both ways
    else if (reachBack === Infinity) swing = fwd;
    else if (reachFwd === Infinity) swing = back;
    else swing = reachFwd > reachBack + 0.05 ? fwd : back;               // both bite; take the later

    door.swingSign = swing;

    /* If the chosen direction grazes something before the full arc, stop the
       leaf just short of it — a door on a short chain. Leaving it short beats
       letting it end up inside a wall. */
    const limit = swing === back ? reachBack : reachFwd;
    if (limit < Math.abs(door.openAngle)) {
      door.openAngle = Math.max(0.55, Math.min(Math.abs(door.openAngle), limit - 0.05));
    }
  }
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

/**
 * A framed photograph.
 *
 * `yaw` is the direction the picture faces: 0 looks toward +z, -PI/2 toward +x,
 * PI toward -z. Positions are given for the *surface* the frame hangs on; the
 * frame is nudged out along its normal by `mount` so it sits proud of the wall
 * instead of being buried in it. One in the old code was left 6 cm into the air
 * off a hallway wall and another was sunk inside a wall, which is exactly the
 * "some of them are missing, some are floating" the player reported.
 */
export function pictureFrame(kit, x, y, z, yaw = 0, photoKind = 0, size = 0.5, frameMat = 'woodDark', mount = 0.02) {
  const g = new THREE.Group();
  const fr = new THREE.Mesh(new THREE.BoxGeometry(size + 0.08, size * 0.78 + 0.08, 0.035), getMaterial(frameMat, kit.aniso));
  g.add(fr);
  const tex = photoTexture(photoKind);
  const img = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size * 0.78),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
  );
  img.position.z = 0.021; g.add(img);
  // stand off the surface along the facing normal, so the frame is never buried
  g.position.set(x + Math.sin(yaw) * mount, y, z + Math.cos(yaw) * mount);
  g.rotation.y = yaw;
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
