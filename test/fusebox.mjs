/**
 * The basement fuse box.
 *
 * Players reported that they could not find it and could not tell whether it was
 * even there. Three separate things were wrong:
 *
 *   - the old box was a flat rust panel with a grey leaf that never moved, and
 *     the basement's lights are all dead at that point in the story, so the one
 *     object you had to find was the one object with nothing to see it by;
 *   - the leaf only swung inside `setPower()`, so using the box did nothing
 *     visible until the power was already back on;
 *   - the prompt read `flags.power`, which is never set — the story sets
 *     `flags.powerOn` — so it said "empty socket" forever, even after the fuse
 *     was in and the lights were on.
 *
 * This test locks down all three, plus the touch path.
 *
 *   URL=http://127.0.0.1:8095/ CHROME_PATH=/path/to/chrome node test/fusebox.mjs
 */
import { launch, waitForMenu, URL } from './env.mjs';

const BOX_X = 4.32;
const BOX_Z = -1.2;
const YAW = -Math.PI / 2;                    // face +x, into the east wall

const fails = [];
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${msg}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) fails.push(msg);
};

/** put the player in front of the box and wait for the raycast to settle */
async function lookAtBox(page, dist = 1.3, { flashlight = true } = {}) {
  return page.evaluate(async ([x, z, yaw, dist, fl]) => {
    const g = window.__game;
    g.player.setPosition({ x: x - dist, y: -3.55, z }, 0);
    g.player.yaw = yaw;
    g.player.pitch = 0;
    g.player.applyCamera();
    g.player.setFlashlight(fl);
    /* setPosition is kinematic and the software renderer runs at about 1 fps,
       so poll for the prompt instead of guessing a settle time */
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 150));
      if (g.ui.el.prompt.classList.contains('show')) break;
    }
    return {
      shown: g.ui.el.prompt.classList.contains('show'),
      text: g.ui.el.promptText.textContent
    };
  }, [BOX_X, BOX_Z, YAW, dist, flashlight]);
}

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 480 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await waitForMenu(page);
  await page.click('#menuNav .mbtn[data-act="new"]');
  await page.waitForTimeout(2500);

  /* ------------------------------------------------------------------ */
  /* 1. exists, in the right place, aimed at, reachable                  */
  /* ------------------------------------------------------------------ */
  const placed = await page.evaluate(([bx, bz]) => {
    const g = window.__game;
    const fb = g.building.fuseBox;
    if (!fb) return { missing: true };
    const p = fb.group.getWorldPosition(new (g.camera.position.constructor)());
    let meshes = 0, registered = 0;
    fb.group.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      if (o.userData.ih) registered++;
    });
    return {
      pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
      meshes, registered,
      hasDoor: !!fb.hinge,
      openAngle: +fb.hinge.rotation.y.toFixed(2)
    };
  }, [BOX_X, BOX_Z]);

  ok(!placed.missing, 'the basement has a fuse box object');
  ok(Math.abs(placed.pos?.[0] - BOX_X) < 0.05 && Math.abs(placed.pos?.[2] - BOX_Z) < 0.05,
    'it sits on the laundry east wall where the story puts it', JSON.stringify(placed.pos));
  ok(placed.meshes > 5 && placed.registered === placed.meshes,
    'every mesh of the box answers the same prompt, so you can aim anywhere on it',
    `${placed.registered}/${placed.meshes} meshes`);
  ok(placed.hasDoor && placed.openAngle < -0.5,
    'the door hangs open, so the socket is visible before you touch it',
    `${placed.openAngle} rad`);

  const near = await lookAtBox(page, 1.0);
  ok(near.shown, 'the prompt appears standing at the box', near.text);
  const far = await lookAtBox(page, 1.9);
  ok(far.shown, 'and from a step back', far.text);
  ok(/fuse/i.test(near.text), 'the prompt names the fuse', near.text);

  /* ------------------------------------------------------------------ */
  /* 2. the label tracks reality                                         */
  /* ------------------------------------------------------------------ */
  const labels = await page.evaluate(() => {
    const g = window.__game;
    g.flags.powerOn = false;
    g.building.setPower(false);
    const out = {};
    if (g.inventory.has('fuse')) g.inventory.remove('fuse');
    out.empty = g.story.fuseBoxLabel();
    g.inventory.add('fuse');
    out.carrying = g.story.fuseBoxLabel();
    g.inventory.remove('fuse');
    g.flags.powerOn = true;
    g.building.setPower(true);
    out.powered = g.story.fuseBoxLabel();
    g.flags.powerOn = false;
    g.building.setPower(false);
    return out;
  });
  ok(/empty/i.test(labels.empty) && /fuse/i.test(labels.empty),
    'with no fuse it says the socket is empty', labels.empty);
  ok(/place/i.test(labels.carrying), 'carrying the fuse it says to place it', labels.carrying);
  ok(/power/i.test(labels.powered) && !/empty/i.test(labels.powered),
    'powered, it reports the power is on (the old code read a flag that is never set)',
    labels.powered);

  /* ------------------------------------------------------------------ */
  /* 3. findable in the dark: no flashlight, lights dead                 */
  /* ------------------------------------------------------------------ */
  const beacon = await page.evaluate(() => {
    const g = window.__game;
    const fb = g.building.fuseBox;
    let light = null;
    fb.group.traverse((o) => { if (o.isPointLight) light = o; });
    return {
      hasLight: !!light,
      intensity: light ? +light.intensity.toFixed(2) : 0,
      emissive: +fb.lampMat.emissiveIntensity.toFixed(2),
      allDark: g.building.basementLights.every((l) => l.userData.forcedOff &&
        l.intensity === 0)
    };
  });
  ok(beacon.allDark, 'the basement lights are still dead at this point');
  ok(beacon.hasLight && beacon.intensity > 0,
    'the box carries a light of its own', `intensity ${beacon.intensity}`);
  ok(beacon.emissive > 0, 'the indicator lamp is emissive', `emissive ${beacon.emissive}`);

  /* Pixel proof: from inside the laundry with the flashlight off, the frame
     has to contain the red beacon. It used to be black on black. */
  await lookAtBox(page, 3.0, { flashlight: false });
  await page.evaluate(() => {
    const g = window.__game;
    g.player.setPosition({ x: 0.9, y: -3.55, z: -1.9 }, 0);
    g.player.yaw = -Math.PI / 2; g.player.pitch = 0; g.player.applyCamera();
    g.player.setFlashlight(false);
  });
  await page.waitForTimeout(1500);
  const shot = await page.screenshot();
  const { decodePNG } = await import('./png.mjs');
  const img = decodePNG(shot);
  let red = 0;
  for (let i = 0; i < img.data.length; i += img.channels) {
    const r = img.data[i], gg = img.data[i + 1], b = img.data[i + 2];
    if (r > 30 && r > gg + 12 && r > b + 12) red++;
  }
  ok(red > 15, 'the red beacon is visible across the unlit room', `${red} red px`);

  /* ------------------------------------------------------------------ */
  /* 4. using it: fuse consumed, seated, lights on                       */
  /* ------------------------------------------------------------------ */
  const used = await page.evaluate(async ([x, z, yaw]) => {
    const g = window.__game;
    g.player.setFlashlight(true);
    g.player.setPosition({ x: x - 1.1, y: -3.55, z }, 0);
    g.player.yaw = yaw; g.player.pitch = 0; g.player.applyCamera();
    await new Promise((r) => setTimeout(r, 600));
    if (g.inventory.has('fuse')) g.inventory.remove('fuse');
    g.inventory.add('fuse');
    g.useFuseBox();
    await new Promise((r) => setTimeout(r, 1400));
    return {
      power: g.flags.powerOn,
      consumed: !g.inventory.has('fuse'),
      seated: g.building.fuseBox.fuse.visible,
      label: g.story.fuseBoxLabel(),
      lit: g.building.basementLights.map((l) => !l.userData.forcedOff),
      intensities: g.building.basementLights.map((l) => +l.intensity.toFixed(1)),
      stillOpen: +g.building.fuseBox.hinge.rotation.y.toFixed(2)
    };
  }, [BOX_X, BOX_Z, YAW]);

  ok(used.power, 'using the box with the fuse restores the power');
  ok(used.consumed, 'the fuse leaves the inventory');
  ok(used.seated, 'a fuse is visibly seated in the socket');
  ok(used.lit.every(Boolean) && used.intensities.every((i) => i > 0),
    'the basement lights come back on', JSON.stringify(used.intensities));
  ok(/power/i.test(used.label), 'the label follows the state change', used.label);
  ok(Math.abs(used.stillOpen) > 0.5, 'the door stays open, not snapped shut', `${used.stillOpen}`);

  /* ------------------------------------------------------------------ */
  /* 5. the same thing by thumb                                          */
  /* ------------------------------------------------------------------ */
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true
  });
  await phone.goto(URL, { waitUntil: 'load' });
  await waitForMenu(phone);
  await phone.click('#menuNav .mbtn[data-act="new"]');
  await phone.waitForTimeout(2500);

  const touch = await phone.evaluate(async ([x, z, yaw]) => {
    const g = window.__game;
    g.flags.powerOn = false;
    g.building.setPower(false);
    if (g.inventory.has('fuse')) g.inventory.remove('fuse');
    g.player.setPosition({ x: x - 1.1, y: -3.55, z }, 0);
    g.player.yaw = yaw; g.player.pitch = 0; g.player.applyCamera();
    /* wait for the prompt rather than for a fixed delay: the software renderer
       runs at about 1 fps, so a settle time that is generous on a fast machine
       is not enough here */
    let prompted = false;
    for (let i = 0; i < 40 && !prompted; i++) {
      await new Promise((r) => setTimeout(r, 150));
      prompted = g.ui.el.prompt.classList.contains('show');
    }
    const text = g.ui.el.promptText.textContent;
    g.inventory.add('fuse');
    /* the touch buttons bind `pointerdown`, so drive the real path a thumb
       takes rather than synthesising a touch event they never listen for */
    const btn = document.querySelector('#touchUI [data-act="use"]');
    let path = 'none';
    if (btn) {
      btn.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true
      }));
      btn.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true
      }));
      path = 'on-screen USE';
    } else {
      g.input.virtualPress('KeyE');
      path = 'virtual key';
    }
    await new Promise((r) => setTimeout(r, 1400));
    return {
      isTouch: g.isTouch,
      prompted,
      text,
      path,
      power: g.flags.powerOn,
      seated: g.building.fuseBox.fuse.visible
    };
  }, [BOX_X, BOX_Z, YAW]);

  ok(touch.isTouch, 'the phone build reports touch input');
  ok(touch.prompted && /fuse/i.test(touch.text), 'the prompt shows on a phone', touch.text);
  ok(touch.power && touch.seated,
    'putting the fuse in works by thumb', `${touch.path} -> power ${touch.power}`);

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

if (fails.length) {
  console.log(`\n${fails.length} FAILED:`);
  for (const f of fails) console.log(' - ' + f);
  process.exit(1);
}
console.log('\nOK — the fuse box is findable in the dark, honest in its label, opens, and takes the fuse — by mouse and by thumb.');
