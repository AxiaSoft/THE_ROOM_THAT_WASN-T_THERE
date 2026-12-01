import { chromium, devices } from 'playwright';
const iPhone = devices['iPhone 13'];
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const ctx = await browser.newContext({ ...iPhone, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
page.on('console', m => { if (m.type()==='error') { errs.push(m.text()); console.log('CONSOLE-ERR', m.text()); } });
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 120000 });
await page.tap('.mbtn[data-act="new"]');
await page.waitForTimeout(2200);
const log = [];

// ---------- 1. joystick ----------
await touch('touchStart', [{ x: 150, y: 300, id: 1 }]);
await touch('touchMove',  [{ x: 150, y: 246, id: 1 }]);
const joy = await page.evaluate(() => {
  const g = window.__game;
  const before = g.player.position.clone();
  const stick = { ...g.input.stick };
  g.story.started = false;
  for (let i = 0; i < 60; i++) { g.player.update(1/60, g.input); g.physics.step(1/60); }
  return { stick, moved: +(before.z - g.player.position.z).toFixed(3), baseLive: document.getElementById('stickBase').classList.contains('live') };
});
log.push(`joystick: stick=${JSON.stringify(joy.stick)} movedForward=${joy.moved}m live=${joy.baseLive}`);
await touch('touchEnd', []);
const released = await page.evaluate(() => ({ ...window.__game.input.stick }));
log.push(`joystick released: ${JSON.stringify(released)}`);

// ---------- 2. look drag ----------
const yaw0 = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch }));
await touch('touchStart', [{ x: 620, y: 180, id: 2 }]);
await touch('touchMove',  [{ x: 720, y: 180, id: 2 }]);
await page.waitForTimeout(120);
await touch('touchMove',  [{ x: 800, y: 170, id: 2 }]);
await page.waitForTimeout(500);
await touch('touchEnd', []);
const yaw1 = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch }));
const dYaw = +(yaw1.yaw - yaw0.yaw).toFixed(3), dPitch = +(yaw1.pitch - yaw0.pitch).toFixed(3);
log.push(`look drag 180px: dYaw=${dYaw} dPitch=${dPitch}`);

// ---------- 3. tap to interact (reception desk) ----------
await page.evaluate(() => {
  const g = window.__game;
  g.player.setPosition({ x: -4.4, y: 0.1, z: 9.9 }, 0);
  g.player.pitch = -0.55; g.player.velocity.set(0,0,0); g.player.applyCamera(); g.camera.updateMatrixWorld(true);
});
await page.waitForTimeout(600);
const promptBefore = await page.evaluate(() => document.getElementById('promptText').textContent);
await page.touchscreen.tap(500, 200);
await page.waitForTimeout(700);
const afterTap = await page.evaluate(() => ({
  key: [...window.__game.interaction.entries.values()].some(e => { try { return e.label().includes('Key on a plastic'); } catch(e){ return false; } })
}));
log.push(`tap-to-interact: prompt="${promptBefore}" drawerOpened=${afterTap.key}`);

// ---------- 4. buttons ----------
const btnBox = async (act) => {
  const b = await page.$(`.tbtn[data-act="${act}"]`);
  return b.boundingBox();
};
for (const [act, label] of [['flash','light'],['crouch','crouch'],['pockets','pockets']]) {
  const bb = await btnBox(act);
  await page.touchscreen.tap(bb.x + bb.width/2, bb.y + bb.height/2);
  await page.waitForTimeout(450);
  if (act === 'flash') log.push(`light button: flashlight=${await page.evaluate(() => window.__game.player.flashlightOn)}`);
  if (act === 'crouch') log.push(`crouch button: ctrlHeld=${await page.evaluate(() => window.__game.input.isDown('ControlLeft'))}`);
  if (act === 'pockets') log.push(`pockets button: inventoryOpen=${await page.evaluate(() => window.__game.ui.state.modal)} touchHidden=${await page.evaluate(() => document.getElementById('touchUI').classList.contains('hidden'))}`);
}
await page.screenshot({ path: 'test/m-inventory.png' });
await page.evaluate(() => window.__game.ui.closeInventory());
await page.waitForTimeout(500);

// ---------- 5. pause button ----------
const pb = await btnBox('pause');
await page.touchscreen.tap(pb.x + pb.width/2, pb.y + pb.height/2);
await page.waitForTimeout(600);
log.push(`pause button: state=${await page.evaluate(() => window.__game.state)} overlay=${await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden'))} touchHidden=${await page.evaluate(() => document.getElementById('touchUI').classList.contains('hidden'))}`);
await page.screenshot({ path: 'test/m-pause.png' });

console.log(log.join('\n'));
console.log('ERRORS', errs.length);
await browser.close();
