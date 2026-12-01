import { chromium, devices } from 'playwright';
const iPhone = devices['iPhone 13'];
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const ctx = await b.newContext({ ...iPhone, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
await p.goto('http://127.0.0.1:8080/');
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 120000 });
await p.tap('.mbtn[data-act="new"]');
await p.waitForTimeout(2200);
const before = await p.evaluate(() => ({ w: window.__game.engine.renderer.domElement.width, h: window.__game.engine.renderer.domElement.height, fov: +window.__game.camera.fov.toFixed(1), aspect: +window.__game.camera.aspect.toFixed(2) }));
await p.setViewportSize({ width: 844, height: 390 });   // rotate to landscape
await p.waitForTimeout(1200);
const after = await p.evaluate(() => {
  const g = window.__game;
  return {
    w: g.engine.renderer.domElement.width, h: g.engine.renderer.domElement.height,
    fov: +g.camera.fov.toFixed(1), aspect: +g.camera.aspect.toFixed(2),
    touchVisible: !document.getElementById('touchUI').classList.contains('hidden'),
    btnInView: (() => { const r = document.querySelector('.tbtn[data-act="use"]').getBoundingClientRect(); return r.right <= window.innerWidth && r.bottom <= window.innerHeight; })()
  };
});
console.log('portrait :', JSON.stringify(before));
console.log('landscape:', JSON.stringify(after));
console.log('ERRORS', errs.length);
await b.close();
