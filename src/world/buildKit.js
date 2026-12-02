import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getMaterial, textureMetres } from './materials.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);

/**
 * BuildKit — a small architectural DSL.
 * Static surfaces are batched per material and merged into single draw calls;
 * colliders are mirrored into the Rapier world as static cuboids.
 */
export class BuildKit {
  constructor(physics, anisotropy = 4, name = 'zone') {
    this.physics = physics;
    this.aniso = anisotropy;
    this.name = name;
    this.root = new THREE.Group();
    this.root.name = name;
    this.batch = new Map();       // materialName -> geometry[]
    this.lights = [];
    this.interactables = [];
    this.batchesFlushed = false;
  }

  staticMat(name) { return getMaterial(name, this.aniso); }

  /* -------- raw primitives -------- */

  /**
   * Rescale a BoxGeometry's UVs so the texture tiles in world metres.
   *
   * A BoxGeometry carries 0..1 UVs on every face, so a texture would otherwise
   * be stretched to fit whatever the face measures: one 512 px tile smeared
   * across a 3.0 x 21.0 m wall while a 1.40 x 0.40 m tread next to it gets the
   * same single tile. At close range that reads as flat colour with a faint
   * smear, which is what makes a surface look like a dead texture. Sizing the
   * UVs to the geometry's real extent gives one texel density for the whole
   * building, so tread, landing and wall all show the same grain at the same
   * scale.
   *
   * Face order is +x, -x, +y, -y, +z, -z; the U axis runs along z for the x
   * faces, x for the z faces, and U/V are x/z on the horizontal faces.
   */
  static sizeBoxUVs(geo, size, metres) {
    const uv = geo.attributes && geo.attributes.uv;
    if (!uv || !metres || metres <= 0) return geo;
    const SU = [size.z, size.z, size.x, size.x, size.x, size.x];
    const SV = [size.y, size.y, size.z, size.z, size.z, size.z];
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);
      uv.setXY(i, (uv.getX(i) * (SU[face] ?? 1)) / metres,
                  (uv.getY(i) * (SV[face] ?? 1)) / metres);
    }
    uv.needsUpdate = true;
    return geo;
  }

  /**
   * Batched static box. pos = center, size = full extents.
   *
   * UVs are sized in WORLD METRES, not in "one tile per face".
   *
   * A BoxGeometry carries 0..1 UVs on every face, so without this a single
   * 512 px tile is mapped across whatever the face measures - one tile over a
   * 1.40 x 0.40 m stair tread and the *same* single tile over a 3.0 x 21.0 m
   * wall. A texture stretched 21x reads as flat colour with a faint smear,
   * which is exactly what "dead texture" looks like up close, and it is why the
   * stairwell - the one place you stand close enough to read a surface - looked
   * worst.
   *
   * The box's per-face UV layout is +x, -x, +y, -y, +z, -z with the U axis
   * running along z for the x faces, x for the z faces, and U/V = x/z for the
   * horizontal faces. Scaling each face by its own real dimensions and then by
   * `textureMetres` (how many metres one tile covers) makes every surface in the
   * building share one consistent texel density, and makes a 0.4 m tread and a
   * 5.4 m landing read as the same material at the same scale.
   */
  box(pos, size, matName, opts = {}) {
    const mat = this.staticMat(matName);
    const geo = BOX.clone();
    geo.scale(size.x, size.y, size.z);
    geo.applyMatrix4(new THREE.Matrix4().makeRotationY(opts.yaw || 0));
    geo.translate(pos.x, pos.y, pos.z);

    /* world-sized UVs; opts.uvScale still works as a multiplier for props that
       want a deliberately coarser or finer weave than the default */
    const m = (opts.textureMetres ?? textureMetres(matName)) * (opts.uvScale || 1);
    BuildKit.sizeBoxUVs(geo, size, m);
    if (!this.batch.has(matName)) this.batch.set(matName, []);
    this.batch.get(matName).push(geo);
    if (opts.collider !== false) {
      this.physics.addBox(pos, { x: size.x / 2, y: size.y / 2, z: size.z / 2 }, opts.yaw || 0);
    }
    return null;
  }

  /** Non-batched individual mesh (props, animated things). */
  mesh(geo, matName, pos = { x: 0, y: 0, z: 0 }, opts = {}) {
    const mat = typeof matName === 'string' ? this.staticMat(matName) : matName;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos.x, pos.y, pos.z);
    if (opts.rot) m.rotation.set(opts.rot.x || 0, opts.rot.y || 0, opts.rot.z || 0);
    m.castShadow = opts.castShadow !== false;
    m.receiveShadow = opts.receiveShadow !== false;
    this.root.add(m);
    return m;
  }

  /** Individual collidable box mesh (for props that need to block the player). */
  solidBox(pos, size, matName, opts = {}) {
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const tm = (opts.textureMetres ?? textureMetres(matName)) * (opts.uvScale || 1);
    BuildKit.sizeBoxUVs(geo, size, tm);
    const m = this.mesh(geo, matName, pos, opts);
    m.rotation.y = opts.yaw || 0;
    if (opts.collider !== false) {
      this.physics.addBox(pos, { x: size.x / 2, y: size.y / 2, z: size.z / 2 }, opts.yaw || 0);
    }
    return m;
  }

  /* -------- architecture -------- */

  floorSlab(x, z, w, d, y, matName = 'woodFloor', thickness = 0.22) {
    this.box({ x, y: y - thickness / 2, z }, { x: w, y: thickness, z: d }, matName, { uvScale: 1 });
  }

  ceilingSlab(x, z, w, d, y, matName = 'ceiling', thickness = 0.2) {
    this.box({ x, y: y + thickness / 2, z }, { x: w, y: thickness, z: d }, matName, { collider: true });
  }

  /**
   * Wall between two points with door/window openings.
   * openings: [{ at, w, bottom, top }] where `at` is the centre distance from a.
   */
  wall(a, b, y, h, matName, openings = [], t = 0.16, opts = {}) {
    const alongX = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
    let start, end;
    if (alongX) {
      start = Math.min(a.x, b.x); end = Math.max(a.x, b.x);
    } else {
      start = Math.min(a.z, b.z); end = Math.max(a.z, b.z);
    }
    const L = end - start;
    if (L <= 0.001) return;
    const fixed = alongX ? a.z : a.x;
    // NOTE: the box size below already encodes the wall direction, so no extra
    // rotation is applied here (rotating would swap the extents).
    const yaw = 0;

    const sorted = openings
      .map((o) => ({ at: o.at, w: o.w, bottom: o.bottom ?? 0, top: o.top ?? 2.05 }))
      .sort((p, q) => p.at - q.at);

    const place = (from, to, y0, y1) => {
      const len = to - from;
      if (len <= 0.002 || y1 - y0 <= 0.002) return;
      const c = start + from + len / 2;   // absolute position along the wall axis
      const cx = alongX ? c : fixed;
      const cz = alongX ? fixed : c;
      this.box({ x: cx, y: y + (y0 + y1) / 2, z: cz }, { x: alongX ? len : t, y: y1 - y0, z: alongX ? t : len }, matName, { yaw });
    };

    let cursor = 0;
    for (const op of sorted) {
      const s = Math.max(0, op.at - op.w / 2);
      const e = Math.min(L, op.at + op.w / 2);
      place(cursor, s, 0, h);
      if (op.bottom > 0) place(s, e, 0, op.bottom);
      if (op.top < h) place(s, e, op.top, h);
      cursor = e;
    }
    place(cursor, L, 0, h);
  }

  /** Simple 4-wall room (openings applied per side). */
  room(cfg) {
    const { x, z, w, d, y, h } = cfg;
    const t = cfg.t ?? 0.16;
    const mat = cfg.mat ?? 'wallpaper';
    const floorMat = cfg.floorMat ?? 'woodFloor';
    const ceilMat = cfg.ceilMat ?? 'ceiling';
    const x0 = x - w / 2, x1 = x + w / 2;
    const z0 = z - d / 2, z1 = z + d / 2;
    if (cfg.floor !== false) this.floorSlab(x, z, w, d, y, floorMat);
    if (cfg.ceiling !== false) this.ceilingSlab(x, z, w, d, y + h, ceilMat);
    if (cfg.walls !== false) {
      const ow = cfg.openings || {};
      this.wall({ x: x0, z: z0 }, { x: x1, z: z0 }, y, h, cfg.matN ?? mat, ow.north || [], t);
      this.wall({ x: x0, z: z1 }, { x: x1, z: z1 }, y, h, cfg.matS ?? mat, ow.south || [], t);
      this.wall({ x: x0, z: z0 }, { x: x0, z: z1 }, y, h, cfg.matW ?? mat, ow.west || [], t);
      this.wall({ x: x1, z: z0 }, { x: x1, z: z1 }, y, h, cfg.matE ?? mat, ow.east || [], t);
    }
    this.lastRoom = { x0, x1, z0, z1, y, h };
    return this.lastRoom;
  }

  /**
   * Invisible slope collider used under stair steps so the character controller
   * walks up smoothly instead of fighting autostep.
   */
  slopeCollider(x, zA, yAtZA, zB, yAtZB, width) {
    /*
     * Orientation-safe. The argument order is *not* assumed: whichever of the
     * two z values is smaller is treated as the low end, so a flight that runs
     * in -z (built as "mouth, landing") and one that runs in +z produce the
     * same slab instead of a mirrored one.
     *
     * Both of the earlier bugs came from skipping that normalisation:
     *  - `atan2(dy, dz)` with dz < 0 returned 160 degrees, tilting the slab the
     *    wrong way along its own length;
     *  - the vertical offset divided by cos(angle), so a negative cosine pushed
     *    the slab *above* the walking line. Together that made the west flight
     *    sit 0.25 m proud of the nosings - a lip you could not step over.
     *
     * The top face is the line: the centre is dropped below it by half the
     * thickness measured along the slab normal. Measured *vertically* that is
     * (t/2) / cos(angle), because the face is inclined and a vertical drop has
     * to travel further than the perpendicular one. Dividing (not multiplying)
     * is what puts the top face exactly on the nosings: a multiply leaves the
     * slab a uniform 0.044 m proud and you can feel it as a lip at the foot.
     */
    let zLow = zA, zHigh = zB, yLow = yAtZA, yHigh = yAtZB;
    if (zHigh < zLow) { zLow = zB; zHigh = zA; yLow = yAtZB; yHigh = yAtZA; }
    const dz = zHigh - zLow;
    const dy = yHigh - yLow;
    const len = Math.hypot(dz, dy);
    const slope = Math.atan2(dy, dz);
    const thickness = 0.24;
    const midY = (yLow + yHigh) / 2 - (thickness / 2) / Math.cos(slope);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-slope, 0, 0));
    this.physics.addBoxQuat(
      { x, y: midY, z: (zLow + zHigh) / 2 },
      { x: width / 2, y: thickness / 2, z: len / 2 },
      q
    );
  }

  /* -------- lighting -------- */

  lamp(cfg) {
    const {
      x, y, z, color = 0xffd9a0, intensity = 6, distance = 9,
      flicker = 0, shadows = false, bulb = true, shade = true, base = 0
    } = cfg;
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    light.castShadow = shadows;
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.002;
    light.shadow.camera.far = distance;
    if (base) light.userData.baseIntensity = base; else light.userData.baseIntensity = intensity;
    light.userData.flicker = flicker;
    light.userData.phase = Math.random() * 100;
    this.root.add(light);
    this.lights.push(light);
    if (bulb) {
      const bulbGeo = new THREE.SphereGeometry(0.055, 8, 6);
      const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.0) });
      const b = new THREE.Mesh(bulbGeo, bm);
      b.position.set(x, y, z);
      this.root.add(b);
      light.userData.bulb = b;
    }
    if (shade) {
      const shadeGeo = new THREE.CylinderGeometry(0.16, 0.26, 0.14, 12, 1, true);
      const sm = new THREE.MeshStandardMaterial({ color: 0x241d14, roughness: 0.9, side: THREE.DoubleSide });
      const s = new THREE.Mesh(shadeGeo, sm);
      s.position.set(x, y + 0.08, z);
      this.root.add(s);
    }
    return light;
  }

  /** Rectangular fluorescent panel (basement / reception). */
  strip(cfg) {
    const { x, y, z, w = 1.2, d = 0.18, color = 0xdce8ff, intensity = 8, distance = 8, flicker = 0.2 } = cfg;
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    light.userData.baseIntensity = intensity;
    light.userData.flicker = flicker;
    light.userData.phase = Math.random() * 100;
    this.root.add(light);
    this.lights.push(light);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.06, d),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color) })
    );
    panel.position.set(x, y, z);
    this.root.add(panel);
    light.userData.bulb = panel;
    return light;
  }

  /* -------- finalisation -------- */

  flush() {
    if (this.batchesFlushed) return this.root;
    for (const [matName, geos] of this.batch) {
      if (!geos.length) continue;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) {
        // fallback: add separately
        for (const g of geos) this.root.add(new THREE.Mesh(g, this.staticMat(matName)));
        continue;
      }
      const mesh = new THREE.Mesh(merged, this.staticMat(matName));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      for (const g of geos) if (g !== merged) g.dispose?.();
    }
    this.batch.clear();
    this.batchesFlushed = true;
    return this.root;
  }

  dispose() {
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
      }
    });
  }
}
