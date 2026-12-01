/**
 * Door geometry audit.
 *
 * Two things used to be wrong with every door in the building and neither was
 * visible until you tried to walk through one:
 *
 *   1. the leaf hung a whole width away from its opening, so a closed door left
 *      a door-sized hole in the wall and an open door swung through the wall;
 *   2. the swing direction was hard-coded towards the corridor, so leaves swept
 *      through the opposite wall — and, worse, swept through the player.
 *
 * This walks all of them in a real browser and asserts:
 *   - each leaf covers exactly its opening (spans one door width, and sits where
 *     the opening is)
 *   - at full open no part of the leaf is inside a wall
 *   - the leaf is never buried at any point of its arc
 *   - opening and closing actually reaches the target angle
 *   - a door opening onto the player pushes them out instead of jamming
 *
 *   node test/doors.mjs [url]
 */
import { URL as TEST_URL, launch, waitForMenu } from './env.mjs';

const URL = process.argv[2] || TEST_URL;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(URL, { waitUntil: 'load' });
await waitForMenu(page);
await page.click('#menuNav .mbtn[data-act="new"]');
await page.waitForTimeout(2500);

/* ------------------------------------------------------------------ */
/*  geometry                                                          */
/* ------------------------------------------------------------------ */
const report = await page.evaluate(() => {
  const g = window.__game;
  const statics = [...g.physics.colliderInfo.values()];

  /* deepest penetration of a point into any static box, in metres */
  function depth(px, pz, py) {
    let worst = 0;
    for (const b of statics) {
      if (py < b.minY - 0.01 || py > b.maxY + 0.01) continue;
      const yaw = b.yaw || 0;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = px - b.pos.x, dz = pz - b.pos.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const ox = b.half.x - Math.abs(lx);
      const oz = b.half.z - Math.abs(lz);
      if (ox > 0 && oz > 0) worst = Math.max(worst, Math.min(ox, oz));
    }
    return worst;
  }

  /* worst penetration along the leaf at a given swing offset */
  function leafDepth(d, offset) {
    const yaw = d.initialYaw + offset;
    const dir = d.hingeRight ? -1 : 1;
    let worst = 0;
    for (let i = 1; i <= 10; i++) {
      const lx = dir * d.width * (i / 10);
      const px = d.group.position.x + lx * Math.cos(yaw);
      const pz = d.group.position.z - lx * Math.sin(yaw);
      /* the leaf is a full-height panel; sample its middle and its edges */
      for (const fy of [0.15, 0.5, 0.88]) {
        worst = Math.max(worst, depth(px, pz, d.group.position.y + d.height * fy));
      }
    }
    return +worst.toFixed(3);
  }

  return g.building.doorList.map((d) => {
    const tip = d.leafTip(0, { x: 0, z: 0 });
    const hinge = d.group.position;
    const alongX = Math.abs(Math.cos(d.initialYaw)) > 0.5;
    const a = alongX ? hinge.x : hinge.z;
    const b = alongX ? tip.x : tip.z;
    const span = Math.abs(b - a);

    /* sweep the whole arc the door will actually travel */
    let worstArc = 0;
    const steps = 24;
    for (let i = 1; i <= steps; i++) {
      const off = (d.swingSign * d.openAngle * i) / steps;
      worstArc = Math.max(worstArc, leafDepth(d, off));
    }

    return {
      id: d.id,
      width: +d.width.toFixed(3),
      span: +span.toFixed(3),
      alongX,
      openDeg: +((d.openAngle * 180) / Math.PI).toFixed(1),
      swing: d.swingSign,
      worstAtOpen: leafDepth(d, d.swingSign * d.openAngle),
      worstArc: +worstArc.toFixed(3)
    };
  });
});

/* ------------------------------------------------------------------ */
/*  motion                                                            */
/* ------------------------------------------------------------------ */
const motion = await page.evaluate(async () => {
  const g = window.__game;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /* Software-rendered CI runs at a couple of frames a second, so the render
     loop cannot be used as a clock here. Step the doors by hand instead. */
  const settle = (d) => {
    for (let i = 0; i < 600 && Math.abs(d.angle - d.target) > 0.001; i++) d.update(0.05);
  };
  const out = [];
  for (const id of ['door_12', 'door_2', 'door_19']) {
    const d = g.building.doors.get(id);
    if (!d) continue;
    d.locked = false;
    d.open();
    settle(d);
    const opened = d.angle;
    d.close();
    settle(d);
    const closed = d.angle;
    out.push({
      id,
      opened: +opened.toFixed(3),
      targetOpen: +(d.swingSign * d.openAngle).toFixed(3),
      closed: +closed.toFixed(3),
      colliderBack: d.body?.collider?.isEnabled?.() ?? null
    });
  }
  await wait(50);
  return out;
});

/* ------------------------------------------------------------------ */
/*  the door pushes the player instead of jamming half-closed          */
/* ------------------------------------------------------------------ */
const push = await page.evaluate(async () => {
  const g = window.__game;
  const d = g.building.doors.get('door_1');
  if (!d) return null;
  const settle = (door) => {
    for (let i = 0; i < 600 && Math.abs(door.angle - door.target) > 0.001; i++) door.update(0.05);
  };
  d.locked = false;
  if (d.isOpen) d.close();
  settle(d);

  /* Stand *inside* the arc: a little way out from the hinge, on the line the
     leaf sweeps along. That is the spot the old code locked onto. */
  const hinge = d.group.position;
  const yaw = d.initialYaw;
  const start = { x: hinge.x + 0.42 * Math.cos(yaw), y: hinge.y + 0.05, z: hinge.z - 0.42 * Math.sin(yaw) };
  g.player.setPosition(start, 0);
  await new Promise((r) => setTimeout(r, 400));   // let the capsule settle on the floor
  const placed = { x: +g.player.position.x.toFixed(2), y: +g.player.position.y.toFixed(2), z: +g.player.position.z.toFixed(2) };

  /* distance from the player to the leaf's mid-plane, before and after */
  const distToLeaf = () => {
    const a = d.initialYaw + d.angle;
    const sx = Math.cos(a), sz = -Math.sin(a);
    const dx = g.player.position.x - hinge.x;
    const dz = g.player.position.z - hinge.z;
    return Math.abs(dx * -sz + dz * sx);
  };
  const before = distToLeaf();
  d.open();
  for (let i = 0; i < 400 && Math.abs(d.angle - d.target) > 0.001; i++) d.update(0.05);
  const after = distToLeaf();
  return {
    id: 'door_1',
    placed,
    clearanceBefore: +before.toFixed(3),
    clearanceAfter: +after.toFixed(3),
    angle: +d.angle.toFixed(3),
    target: +(d.swingSign * d.openAngle).toFixed(3)
  };
});

await browser.close();

/* ------------------------------------------------------------------ */
/*  verdict                                                           */
/* ------------------------------------------------------------------ */
const problems = [];
for (const r of report) {
  if (Math.abs(r.span - r.width) > 0.03) {
    problems.push(`${r.id}: leaf spans ${r.span} m but is ${r.width} m wide — it is not covering its opening`);
  }
  if (r.worstAtOpen > 0.03) {
    problems.push(`${r.id}: at full open the leaf is ${r.worstAtOpen} m inside a wall`);
  }
  if (r.worstArc > 0.05) {
    problems.push(`${r.id}: the leaf passes ${r.worstArc} m into a wall during its swing`);
  }
  if (r.swing !== 1 && r.swing !== -1) {
    problems.push(`${r.id}: swing direction was never resolved`);
  }
}
for (const m of motion) {
  if (Math.abs(m.opened - m.targetOpen) > 0.05) {
    problems.push(`${m.id}: opened to ${m.opened} rad, expected ${m.targetOpen}`);
  }
  if (Math.abs(m.closed) > 0.05) {
    problems.push(`${m.id}: did not shut — still at ${m.closed} rad`);
  }
  if (m.colliderBack !== true) {
    problems.push(`${m.id}: collider was not re-enabled after closing`);
  }
}
if (push) {
  /* the door must finish its arc even with someone standing in the way … */
  if (Math.abs(push.angle - push.target) > 0.06) {
    problems.push(`door_1: jammed at ${push.angle} rad instead of ${push.target} when the player stood in the arc`);
  }
  /* … and the player must end up clear of the leaf instead of inside it */
  if (push.clearanceBefore < 0.2 && push.clearanceAfter < 0.28) {
    problems.push(`door_1: player was not pushed out of the swing (clearance ${push.clearanceBefore} → ${push.clearanceAfter} m)`);
  }
}
for (const e of errors) problems.push(`page error: ${e}`);

console.log('door'.padEnd(15), 'width  span  open    swing  arc   worst');
for (const r of report) {
  console.log(String(r.id).padEnd(15), String(r.width).padEnd(6), String(r.span).padEnd(5),
    String(r.openDeg + '°').padEnd(7), String(r.swing).padEnd(6),
    String(r.worstArc).padEnd(5), r.worstAtOpen);
}
console.log('\nmotion:', JSON.stringify(motion));
console.log('player-in-arc:', JSON.stringify(push));

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error('  • ' + p);
  process.exit(1);
}
console.log(`\nOK — ${report.length} doors sit in their openings, swing clear, and close fully`);
