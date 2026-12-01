import { chromium } from 'playwright';

const URL = process.env.URL || 'http://127.0.0.1:8080/';
const errors = [];
const logs = [];

const browser = await chromium.launch({
  args: [
    '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'
  ]
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => {
  logs.push(`[${m.type()}] ${m.text()}`);
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('requestfailed', (r) => errors.push('REQFAIL: ' + r.url() + ' ' + r.failure()?.errorText));

await page.goto(URL, { waitUntil: 'load' });

// wait for menu or fatal
await page.waitForFunction(() => {
  const menu = document.getElementById('menu');
  const fatal = document.getElementById('fatal');
  return (menu && !menu.classList.contains('hidden')) || (fatal && !fatal.classList.contains('hidden'));
}, { timeout: 60000 }).catch(() => errors.push('TIMEOUT waiting for menu'));

const fatalVisible = await page.evaluate(() => !document.getElementById('fatal').classList.contains('hidden'));
if (fatalVisible) {
  const msg = await page.evaluate(() => document.getElementById('fatalMsg').textContent);
  errors.push('FATAL: ' + msg);
}

await page.waitForTimeout(1500);
await page.screenshot({ path: 'test/shot-menu.png' });

// start a new game
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(4000);
await page.screenshot({ path: 'test/shot-game.png' });

// walk forward + look
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyW');
await page.mouse.move(640, 360);
await page.waitForTimeout(600);
await page.screenshot({ path: 'test/shot-walk.png' });

// flashlight
await page.keyboard.press('KeyF');
await page.waitForTimeout(500);
await page.screenshot({ path: 'test/shot-flash.png' });

// inventory
await page.keyboard.press('Tab');
await page.waitForTimeout(700);
await page.screenshot({ path: 'test/shot-inv.png' });
await page.keyboard.press('Tab');
await page.waitForTimeout(400);

// poke internals for a state dump
const state = await page.evaluate(() => {
  const g = window.__game;
  if (!g) return { error: 'no game' };
  return {
    state: g.state,
    fps: g.engine.fps,
    drawCalls: g.engine.renderer.info.render.calls,
    triangles: g.engine.renderer.info.render.triangles,
    player: g.player ? { x: +g.player.position.x.toFixed(2), y: +g.player.position.y.toFixed(2), z: +g.player.position.z.toFixed(2) } : null,
    chapter: g.story?.chapter,
    doors: g.building?.doorList.length,
    lights: g.building?.lights.length,
    interactables: g.interaction?.targets.length
  };
});

console.log('STATE', JSON.stringify(state, null, 2));
console.log('ERRORS', JSON.stringify(errors, null, 2));
console.log('LOGS', logs.slice(-25).join('\n'));

await browser.close();
process.exit(errors.length ? 1 : 0);
