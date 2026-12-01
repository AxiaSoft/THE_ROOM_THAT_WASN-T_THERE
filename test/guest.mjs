import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(900);
const out = await page.evaluate(() => {
  const g = window.__game; const log = []; const say = m => log.push(m);
  const tp = (x,y,z,yaw,pitch=0) => { g.player.setPosition({x,y,z}, yaw); g.player.pitch = pitch; g.player.velocity.set(0,0,0); g.player.vy=0; g.player.applyCamera(); g.camera.updateMatrixWorld(true); };
  const step = (n) => { for (let i=0;i<n;i++) { g.player.applyCamera(); g.camera.updateMatrixWorld(true); g.guest.update(1/60); } };
  g.story.started = false; // freeze scripted events

  tp(0, 7.2, 3.0, Math.PI);          // yaw PI -> forward (0,0,+1), guest ahead
  g.guest.spawn({ x: 0, y: 7.2, z: 8.0 }, { mode: 'vanish', facing: 0 });
  step(30); say('vanish: seen 0.5s active=' + g.guest.active + ' lookedAt=' + g.guest.lookedAtTimer.toFixed(2));
  g.player.yaw = 0; g.player.applyCamera();   // now look away toward -z
  step(40); say('vanish: after looking away 0.66s active=' + g.guest.active + ' reason=' + g.guest.despawnReason);

  tp(0, 7.2, 3.0, Math.PI);
  g.guest.spawn({ x: 0, y: 7.2, z: 5.0 }, { mode: 'approach' });
  step(120); say('approach: after 2s dist=' + (g.guest.mesh ? Math.hypot(g.guest.mesh.position.x, g.guest.mesh.position.z - 3).toFixed(2) : 'gone') + ' active=' + g.guest.active);

  tp(0, 14.4, 9.0, Math.PI);
  g.guest.spawn({ x: 0, y: 14.4, z: 7.0 }, { mode: 'stay', facing: 0 });
  step(300); say('stay: after 5s active=' + g.guest.active);
  say('guest mesh visible=' + (g.guest.mesh ? g.guest.mesh.visible : 'n/a'));
  return log.join('\n');
});
console.log(out);
await page.evaluate(() => {
  const g = window.__game;
  g.player.setPosition({x: 0, y: 14.45, z: 10.2}, Math.PI);
  g.player.pitch = 0.02; g.player.velocity.set(0,0,0); g.player.applyCamera();
  g.guest.spawn({ x: 0, y: 14.4, z: 6.4 }, { mode: 'stay', facing: 0 });
});
await page.waitForTimeout(1600);
await page.screenshot({ path: 'test/guest-encounter.png' });
console.log('ERRORS', errs.length);
await browser.close();
