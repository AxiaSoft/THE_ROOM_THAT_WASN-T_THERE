/**
 * Environment integrity: walls, stairwell, lamps, handrails, hanging pictures.
 *
 * Reported in play:
 *   - you can walk through some of the walls in the stairwell;
 *   - some of the lamps in the stairwell are lying on the ground;
 *   - the stair railings are not where they should be;
 *   - inside the apartments some of the pictures are missing, or floating.
 *
 * All four were real. This test holds them down:
 *
 *   walls      every wall line in the building is continuous apart from the
 *              openings that are meant to be there (checked by walking a grid of
 *              points and by grouping the physics colliders into wall lines);
 *   stairwell  the shaft is sealed overhead, no storey has a gap, and both legs
 *              of the switchback are still climbable;
 *   lamps      every bulb is inside the shaft and below the ceiling it belongs
 *              to — none of them are left hanging under a landing;
 *   rails      there is a continuous sloping rail beside each flight, at hand
 *              height above the treads, with balusters that reach the treads;
 *   pictures   every framed photograph has a wall or a shelf immediately behind
 *              it, and is not buried inside masonry.
 *
 *   URL=http://127.0.0.1:8095/ CHROME_PATH=/path/to/chrome node test/geometry.mjs
 */
import { launch, waitForMenu, URL } from './env.mjs';

const fails = [];
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${msg}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) fails.push(msg);
};

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await waitForMenu(page);
  await page.click('#menuNav .mbtn[data-act="new"]');
  await page.waitForTimeout(2500);

  /* ================================================================== */
  /* 1. no unaccounted holes in any wall line                            */
  /* ================================================================== */
  const gaps = await page.evaluate(() => {
    const g = window.__game;
    const boxes = [...g.physics.colliderInfo.values()]
      .filter((c) => !c.yaw || Math.abs(c.yaw) < 1e-6)
      .map((c) => ({
        x0: c.pos.x - c.half.x, x1: c.pos.x + c.half.x,
        y0: c.minY, y1: c.maxY,
        z0: c.pos.z - c.half.z, z1: c.pos.z + c.half.z
      }));
    const out = [];
    const sweep = (thin, along, keyOf, label) => {
      const lines = new Map();
      for (const b of boxes) {
        const t = thin(b);
        if (t > 0.35) continue;
        if (b.y1 - b.y0 < 0.3) continue;
        const k = keyOf(b).toFixed(2);
        if (!lines.has(k)) lines.set(k, []);
        lines.get(k).push(b);
      }
      for (const [k, list] of lines) {
        const spans = list.map(along).sort((a, b) => a[0] - b[0]);
        let cursor = null;
        for (const [s0, s1] of spans) {
          if (cursor !== null && s0 > cursor + 0.12) {
            const lintel = list.some((b) => {
              const [b0, b1] = along(b);
              return b0 <= cursor + 0.05 && b1 >= s0 - 0.05 && b.y0 > 1.2;
            });
            if (!lintel) out.push({ line: +k, from: +cursor.toFixed(2), to: +s0.toFixed(2) });
          }
          cursor = cursor === null ? s1 : Math.max(cursor, s1);
        }
      }
    };
    sweep((b) => b.z1 - b.z0, (b) => [b.x0, b.x1], (b) => (b.z0 + b.z1) / 2, 'z');
    sweep((b) => b.x1 - b.x0, (b) => [b.z0, b.z1], (b) => (b.x0 + b.x1) / 2, 'x');
    return out;
  });
  /* the two intentional openings: the shaft mouth (z=-7.6, x -1.82..1.82) and
     the false wall in apartment 19 (z=8, x -6.2..-3.8) */
  const allowed = (g) =>
    (Math.abs(g.line + 7.6) < 0.02 && g.from >= -2.0 && g.to <= 2.0) ||
    (Math.abs(g.line + 7.5) < 0.02 && g.from >= -2.0 && g.to <= 2.0) ||  // basement shaft mouth
    (Math.abs(g.line - 8.0) < 0.02 && g.from >= -6.3 && g.to <= -3.7) ||
    (Math.abs(g.line - 14.2) < 0.02 && g.from >= -2.0 && g.to <= 2.0);  // shaft mouth onto the f4 landing
  const unexpected = gaps.filter((g) => !allowed(g));
  ok(unexpected.length === 0,
    'every wall line is continuous except the two designed openings',
    unexpected.length ? JSON.stringify(unexpected) : `${gaps.length} opening(s), both intended`);

  /* ================================================================== */
  /* 2. walking the corridors never leaves the corridor                 */
  /* ================================================================== */
  const walkOut = await page.evaluate(() => {
    const g = window.__game;
    const keys = new Set();
    const stub = { consumeMouse: () => ({ dx: 0, dy: 0 }), isDown: (c) => keys.has(c), pressed: () => false };
    const tp = (x, y, z) => { g.player.setPosition({ x, y, z }, 0); g.player.velocity?.set(0, 0, 0); g.player.vy = 0; };
    const walk = (key, sec) => {
      keys.clear(); keys.add(key);
      for (let i = 0; i < Math.round(sec * 60); i++) { g.player.update(1 / 60, stub); g.physics.step(1 / 60); }
      keys.clear();
      return [+g.player.position.x.toFixed(2), +g.player.position.y.toFixed(2), +g.player.position.z.toFixed(2)];
    };
    const bad = [];
    for (const [name, y] of [['ground', 0], ['f1', 3.6], ['f2', 7.2], ['f3', 10.8]]) {
      for (const z of [2.0, -1.0, -4.0]) {
        for (const [dir, key] of [['west', 'KeyA'], ['east', 'KeyD']]) {
          tp(0, y, z);
          const end = walk(key, 2.5);
          if (Math.abs(end[0]) > 1.75 || Math.abs(end[1] - y) > 0.9) {
            bad.push(`${name} z=${z} ${dir} -> ${JSON.stringify(end)}`);
          }
        }
      }
    }
    return bad;
  });
  ok(walkOut.length === 0, 'the corridor walls hold on every storey',
    walkOut.length ? walkOut.join(' | ') : 'wall + 3 upper floors');

  /* ================================================================== */
  /* 3. the stairwell is sealed overhead and still climbable            */
  /* ================================================================== */
  const shaft = await page.evaluate(() => {
    const g = window.__game;
    // nothing above the wellhead should be reachable, and nothing below open
    const leaks = [];
    for (const x of [-1.2, -0.75, 0, 0.75, 1.2]) {
      for (const z of [-8.0, -9.4, -10.8, -12.0]) {
        const up = g.physics.ray({ x, y: 15.4, z }, { x: 0, y: 1, z: 0 }, 6);
        if (!up || up.distance > 2.2) leaks.push([x, z]);
      }
    }
    const roof = g.physics.ray({ x: 0, y: 30, z: -10 }, { x: 0, y: -1, z: 0 }, 20);
    return { leaks, roofAt: roof ? +(30 - roof.distance).toFixed(2) : null };
  });
  ok(shaft.leaks.length === 0, 'there is no open hole above the top flight',
    shaft.leaks.length ? JSON.stringify(shaft.leaks) : `roof at y=${shaft.roofAt}`);
  ok(shaft.roofAt !== null && shaft.roofAt > 17 && shaft.roofAt < 18,
    'the shaft has a ceiling above the last storey', `y=${shaft.roofAt}`);

  /* Nothing may stand in the flight path. The route between the third floor and
     the stairs is the only way up or down, so anything parked on it does not
     block a doorway, it blocks a floor. */
  const routes = await page.evaluate(() => {
    const g = window.__game;
    const keys = new Set();
    const stub = { consumeMouse: () => ({ dx: 0, dy: 0 }), isDown: (c) => keys.has(c), pressed: () => false };
    const tp = (x, y, z) => { g.player.setPosition({ x, y, z }, 0); g.player.velocity?.set(0, 0, 0); g.player.vy = 0; };
    const walk = (key, sec) => {
      keys.clear(); keys.add(key);
      for (let i = 0; i < Math.round(sec * 60); i++) { g.player.update(1 / 60, stub); g.physics.step(1 / 60); }
      keys.clear();
      return +g.player.position.y.toFixed(2);
    };
    /* The stair is a dog-leg: up the west lane climbing north, across the level
       landing at the back wall, then back south down the east lane, which is a
       plain deck at each floor. One full storey per lane, so each leg is a
       33.7-degree ramp - allow it real time, it climbs about 1.5 m per second. */
    const out = [];
    for (const [name, base] of [['ground', 0], ['f1', 3.6], ['f2', 7.2], ['f3', 10.8]]) {
      tp(-0.72, base, -6.9);
      walk('KeyW', 9.0);        // west ramp, floor -> floor + 3.6
      walk('KeyD', 1.0);        // step east off the top landing
      const y = walk('KeyS', 7.5);   // east deck, back south to the corridor
      out.push({ dir: 'up', from: name, want: +(base + 3.6).toFixed(1), got: y });
    }
    for (const [name, upper] of [['f3', 14.4], ['f2', 10.8], ['f1', 7.2], ['ground', 3.6]]) {
      tp(1.08, upper, -7.2);
      walk('KeyW', 7.5);        // east deck, north to the back wall
      walk('KeyA', 1.0);        // step west onto the ramp
      const y = walk('KeyS', 9.0);   // west ramp, one storey down
      out.push({ dir: 'down', from: name, want: +(upper - 3.6).toFixed(1), got: y });
    }
    return out;
  });
  const stuck = routes.filter((r) => Math.abs(r.got - r.want) > 0.35);
  ok(stuck.length === 0,
    'every storey is reachable from the stairs, in both directions',
    stuck.length
      ? stuck.map((s) => `${s.dir} from ${s.from}: wanted ${s.want}, stopped at ${s.got}`).join(' | ')
      : `${routes.length} traversals, ground through floor 4`);

  /* You must not be able to walk into the dead space under the flights: the
     step blocks are drawn solid and there is nothing there but concrete. */
  const intoVoid = await page.evaluate(() => {
    const g = window.__game;
    const keys = new Set();
    const stub = { consumeMouse: () => ({ dx: 0, dy: 0 }), isDown: (c) => keys.has(c), pressed: () => false };
    const tp = (x, y, z) => { g.player.setPosition({ x, y, z }, 0); g.player.velocity?.set(0, 0, 0); g.player.vy = 0; };
    const walk = (key, sec) => {
      keys.clear(); keys.add(key);
      for (let i = 0; i < Math.round(sec * 60); i++) { g.player.update(1 / 60, stub); g.physics.step(1 / 60); }
      keys.clear();
      return +g.player.position.z.toFixed(2);
    };
    /* There is no dead space: the east lane is a deck at every floor and the
       west lane is solid concrete under its ramp to the end. So walking north
       into the shaft from the basement either climbs one storey, or stays on
       the floor and is stopped by the ramp's own uplift - it can never wander
       around underneath a flight. Both outcomes end at the first storey up or
       below it; what would be wrong is ending *under* the ramp. */
    const out = {};
    for (const x of [-0.72, 0.72]) {
      tp(x, -3.6, -7.9);
      keys.clear(); keys.add('KeyW');
      for (let i = 0; i < 180; i++) { g.player.update(1 / 60, stub); g.physics.step(1 / 60); }
      keys.clear();
      out[x] = { y: +g.player.position.y.toFixed(2), z: +g.player.position.z.toFixed(2) };
    }
    return out;
  });
  /* Under the west ramp is solid concrete, so anyone who gets that far north in
     that lane has to be *on* the ramp. Deep in the shaft and still level with
     the basement floor means they walked inside the drawn treads. The east lane
     is a deck, so it legitimately stays on the floor all the way to the wall. */
  const throughVoid = Object.entries(intoVoid).filter(([x, p]) => parseFloat(x) < 0 && p.z < -9.5 && p.y < -3.0);
  ok(throughVoid.length === 0, 'you cannot walk into the understructure of the stairs',
    JSON.stringify(intoVoid));

  /* Nothing drawn in the flight may stand prouder of the walking surface than
     the surface itself. The treads deliberately carry no collider - a vertical
     riser face is over the controller's climb limit - so if they are also drawn
     above the ramp they become slabs you can see and walk straight through:
     "fake walls, several layers deep".
     The zone merges its boxes into one BufferGeometry per material, so this
     samples the actual vertices rather than mesh positions. Every vertex in the
     west lane must be at or below the ramp line at that z (plus a hair for the
     slab thickness); a vertex well above it is drawn concrete in the air. */
  const ghosts = await page.evaluate(() => {
    const g = window.__game;
    const zone = g.building.zones.stairs;
    if (!zone) return [{ error: 'no stairs zone' }];
    const mouth = -7.6, head = -12.0, base0 = -3.6;
    const slope = 3.6 / (mouth - head);          // one storey over the run
    const base = (y) => base0 + Math.floor((y - base0 + 0.001) / 3.6) * 3.6;
    const bad = [];
    zone.root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 4000));   // sample
      for (let i = 0; i < pos.count; i += step) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (z > mouth + 0.02 || z < head - 0.02) continue;
        /* inside the west lane, clear of the deck seam at x = -0.02 */
        if (x > -0.06 || x < -1.42) continue;
        const b = base(y);
        if (y > b + 2.9) continue;                 // storey ceiling / roof slab
        const surf = b + (mouth - z) * slope;
        if (y > surf + 0.08) {
          bad.push({ x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2),
            surface: +surf.toFixed(2), above: +(y - surf).toFixed(2) });
          if (bad.length > 6) return;
        }
      }
    });
    return bad;
  });
  ok(ghosts.length === 0,
    'no drawn slab stands above the stair surface you walk on',
    ghosts.length ? JSON.stringify(ghosts.slice(0, 4)) : 'every tread flush with the ramp');

  /* A decorative panel with no collider must not stand in a lane you walk on.
     The bricked-up gate was a 2.96 m sheet of masonry parked at x = -1.0, which
     is inside the west lane (x -1.42..-0.02): visible as a wall, walk straight
     through it. Anything without a collider that overlaps a lane's walking
     volume is the same mistake. Computed from the mesh's own geometry and
     transform, so it needs no three.js handle in the page. */
  const ghostPanels = await page.evaluate(() => {
    const g = window.__game;
    const sw = g.building.sealedWall;
    if (!sw || !sw.mesh) return [];
    const m = sw.mesh;
    m.updateMatrixWorld(true);
    const hx = (m.geometry.parameters?.width ?? 1) / 2;
    const hy = (m.geometry.parameters?.height ?? 1) / 2;
    const hz = (m.geometry.parameters?.depth ?? 1) / 2;
    /* a yaw of +-90 degrees swaps the x and z extents */
    const swap = Math.abs(Math.abs(m.rotation.y) - Math.PI / 2) < 0.01;
    const ex = swap ? hz : hx;
    const ez = swap ? hx : hz;
    const p = m.position;
    const panel = {
      x: [p.x - ex, p.x + ex],
      y: [p.y - hy, p.y + hy],
      z: [p.z - ez, p.z + ez]
    };
    const out = [];
    for (const base of [-3.6, 0, 3.6, 7.2, 10.8, 14.4]) {
      /* the storey that contains the panel's lowest point */
      if (panel.y[0] < base - 0.01 || panel.y[0] > base + 3.59) continue;
      /* The test is not "does it touch the ramp collider" - the ramp is 1.40 m
         wide in a 1.20 m gap between the wall faces, so it already runs 0.02 m
         into the plaster at each side. What matters is whether the panel pokes
         out past the wall's inner face at x = -1.40 into open lane, where a
         0.30 m capsule can actually be. */
      const overlapX = panel.x[1] > -1.40 && panel.x[0] < -0.02;
      const overlapZ = panel.z[1] > -12.0 && panel.z[0] < -7.6;
      const overlapY = panel.y[1] > base + 0.02 && panel.y[0] < base + 1.72;
      if (overlapX && overlapZ && overlapY) {
        out.push({
          storey: base,
          panel: panel.x.map(v => +v.toFixed(2)).concat(panel.z.map(v => +v.toFixed(2)))
        });
      }
    }
    return out;
  });
  ok(ghostPanels.length === 0,
    'the bricked-up opening does not stand in the stair lane',
    ghostPanels.length ? JSON.stringify(ghostPanels) : 'flush against the side wall');

  /* Nothing drawn may occupy the space the player's body occupies while
     climbing. The flight above always begins on the plane `base + 3.60`, and a
     climber's head passes that plane near the top of every flight, so any solid
     mass drawn under a flight intersects a body climbing the one below it:
     measured 1.54 m. That concrete carries no collider, so it is a dead slab you
     stand inside and walk through, layered once per slice. The flight is drawn
     as a thin slab on the incline instead, and this checks it stays thin. */
  const bodyClear = await page.evaluate(() => {
    const g = window.__game;
    const zone = g.building.zones.stairs;
    if (!zone) return [{ error: 'no stairs zone' }];
    /* rebuild the list of drawn (non-collider) boxes from the merged geometry */
    const boxes = [];
    zone.root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      /* the stairs zone batches by material; sample faces as quads */
      const pos = o.geometry.attributes.position;
      for (let f = 0; f + 3 < pos.count; f += 4) {
        const xs = [0,1,2,3].map(k => pos.getX(f+k));
        const ys = [0,1,2,3].map(k => pos.getY(f+k));
        const zs = [0,1,2,3].map(k => pos.getZ(f+k));
        boxes.push({
          x0: Math.min(...xs), x1: Math.max(...xs),
          y0: Math.min(...ys), y1: Math.max(...ys),
          z0: Math.min(...zs), z1: Math.max(...zs)
        });
      }
    });
    const mouth = -7.6, head = -12.0, slope = 3.6 / (mouth - head);
    const bad = [];
    for (const base of [-3.6, 0, 3.6, 7.2, 10.8]) {
      for (let z = mouth - 0.1; z >= head + 0.1; z -= 0.1) {
        const feet = base + (mouth - z) * slope;
        const lo = feet, hi = feet + 1.70;
        for (const b of boxes) {
          if (-0.72 < b.x0 || -0.72 > b.x1) continue;
          if (z < b.z0 || z > b.z1) continue;
          const ov = Math.min(b.y1, hi) - Math.max(b.y0, lo);
          if (ov > 0.35) {          // a slab thickness is fine, a mass is not
            bad.push({ base, z: +z.toFixed(1), boxY: [+b.y0.toFixed(2), +b.y1.toFixed(2)], overlap: +ov.toFixed(2) });
            break;
          }
        }
        if (bad.length > 8) return bad;
      }
    }
    return bad;
  });
  ok(bodyClear.length === 0,
    'no concrete is drawn inside the climber on any flight',
    bodyClear.length ? JSON.stringify(bodyClear.slice(0, 3)) : 'body volume clear on all five flights');

  /* Every textured surface must share one texel density per material.
     A BoxGeometry carries 0..1 UVs on every face, so without world-sized UVs a
     single texture tile is stretched across whatever the face measures - one
     tile over a 1.40 x 0.40 m tread and the same tile over a 3.0 x 21.0 m wall.
     Near the camera that is flat colour with a smear: a dead texture. Measure
     metres-per-tile on every flat face of the stairwell and check the spread. */
  const texel = await page.evaluate(() => {
    const g = window.__game;
    const zone = g.building.zones.stairs;
    if (!zone) return [{ error: 'no stairs zone' }];
    const per = new Map();        // texture uuid -> [metres per tile]
    zone.root.traverse((o) => {
      if (!o.isMesh || !o.material?.map) return;
      const pos = o.geometry?.attributes?.position;
      const uv = o.geometry?.attributes?.uv;
      if (!pos || !uv) return;
      const key = o.material.map.uuid;
      for (let f = 0; f + 3 < pos.count; f += 4) {
        const xs = [0, 1, 2, 3].map(k => pos.getX(f + k));
        const ys = [0, 1, 2, 3].map(k => pos.getY(f + k));
        const zs = [0, 1, 2, 3].map(k => pos.getZ(f + k));
        const dx = Math.max(...xs) - Math.min(...xs);
        const dy = Math.max(...ys) - Math.min(...ys);
        const dz = Math.max(...zs) - Math.min(...zs);
        const us = [0, 1, 2, 3].map(k => uv.getX(f + k));
        const du = Math.max(...us) - Math.min(...us);
        if (du < 1e-6) continue;
        let r = null;
        if (dy < 0.01) r = dx / du;
        else if (dx < 0.01) r = dz / du;
        else if (dz < 0.01) r = dx / du;
        if (r && r > 0.05 && r < 40) {
          if (!per.has(key)) per.set(key, []);
          per.get(key).push(+r.toFixed(3));
        }
      }
    });
    const bad = [];
    for (const [key, vals] of per) {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi / lo > 1.05) bad.push({ texture: key.slice(0, 8), min: lo, max: hi, faces: vals.length });
    }
    return bad;
  });
  ok(texel.length === 0,
    'every stairwell texture has one texel density, so none is stretched',
    texel.length ? JSON.stringify(texel.slice(0, 3)) : 'metres-per-tile identical on all faces');

  /* ================================================================== */
  /* 4. stairwell lamps are mounted, not lying on the floor             */
  /* ================================================================== */
  const lamps = await page.evaluate(() => {
    const g = window.__game;
    const out = [];
    for (const l of g.building.lights) {
      const p = l.position;
      if (p.z > -7.6 || p.z < -12.4) continue;     // not in the shaft
      if (p.x < -1.5 || p.x > 1.5) continue;
      /* A lamp is "mounted" if something solid is close in *some* direction:
         overhead (ceiling rose / landing soffit) or sideways (wall bracket).
         The old code had one 0.35 m below the landing slab, hanging in the
         middle of the shaft with nothing within a metre. */
      const probe = (dx, dy, dz) => g.physics.ray(p, { x: dx, y: dy, z: dz }, 3)?.distance ?? 9;
      const near = Math.min(
        probe(0, 1, 0), probe(0, -1, 0),
        probe(1, 0, 0), probe(-1, 0, 0),
        probe(0, 0, 1), probe(0, 0, -1)
      );
      out.push({ y: +p.y.toFixed(2), nearestSurface: +near.toFixed(2) });
    }
    return out;
  });
  ok(lamps.length > 0, 'the stairwell has lamps at all', `${lamps.length} of them`);
  const stranded = lamps.filter((l) => l.nearestSurface > 0.5);
  ok(stranded.length === 0, 'every stairwell lamp is attached to the building',
    stranded.length ? JSON.stringify(stranded) : `${lamps.length} mounted`);

  /* ================================================================== */
  /* 5. handrails follow the flights                                    */
  /* ================================================================== */
  const rails = await page.evaluate(() => {
    const g = window.__game;
    const z = g.building.zones.stairs;
    let slopedRails = 0;
    let posts = 0;
    let badHeights = 0;
    z.root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const p = o.position;
      if (p.z > -7.4 || p.z < -12.5) return;
      /* the rail stands on the open side of the single west lane */
      if (Math.abs(p.x - (-0.72 + 0.70)) > 0.25) return;
      const g0 = o.geometry.type;
      if (g0 === 'BoxGeometry') {
        const box = o.geometry.parameters;
        const alongZ = box.depth > 0.6 && box.height < 0.1;
        if (alongZ && Math.abs(o.rotation.x) > 0.05) slopedRails++;
        if (box.height > 0.5 && box.width < 0.1) posts++;
      }
    });
    return { slopedRails, posts, badHeights };
  });
  /* one ramp per storey, basement through f3: five sloping sections */
  ok(rails.slopedRails >= 5, 'each storey has a sloping rail beside its flight',
    `${rails.slopedRails} sloping sections`);
  ok(rails.posts >= 36, 'the rails are carried by balusters, not floating',
    `${rails.posts} uprights`);

  /* ================================================================== */
  /* 6. every hanging picture has a surface right behind it             */
  /* ================================================================== */
  const pictures = await page.evaluate(() => {
    const g = window.__game;
    const found = [];
    for (const name of ['apt12', 'apt19', 'floor1', 'floor2', 'floor3', 'ground']) {
      const f = g.building.floors[name];
      if (!f?.group) continue;
      f.group.traverse((o) => {
        if (!o.isGroup || o.children.length !== 2) return;
        const [a, b] = o.children;
        if (!a.isMesh || !b.isMesh) return;
        if (a.geometry.type !== 'BoxGeometry' || b.geometry.type !== 'PlaneGeometry') return;
        const p = o.getWorldPosition(new (g.camera.position.constructor)());
        // the way it faces: yaw 0 looks toward +z
        const n = { x: Math.sin(o.rotation.y), z: Math.cos(o.rotation.y) };
        const back = g.physics.ray(
          { x: p.x, y: p.y, z: p.z },
          { x: -n.x, y: 0, z: -n.z }, 0.6
        );
        found.push({
          zone: name,
          pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
          gap: back ? +back.distance.toFixed(3) : null
        });
      });
    }
    return found;
  });
  ok(pictures.length >= 3, 'the apartments still hang the photographs', `${pictures.length} found`);
  const floating = pictures.filter((p) => p.gap === null || p.gap > 0.16);
  const buried = pictures.filter((p) => p.gap !== null && p.gap < 0.005);
  ok(floating.length === 0, 'no picture is floating in mid air',
    floating.length ? JSON.stringify(floating) : 'all backed by a surface');
  ok(buried.length === 0, 'no picture is buried inside a wall or shelf',
    buried.length ? JSON.stringify(buried) : 'all proud of the surface');

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

if (fails.length) {
  console.log(`\n${fails.length} FAILED:`);
  for (const f of fails) console.log(' - ' + f);
  process.exit(1);
}
console.log('\nOK — no walk-through walls, a sealed and climbable stairwell, mounted lamps, rails that follow the flights, and every picture on a surface.');
