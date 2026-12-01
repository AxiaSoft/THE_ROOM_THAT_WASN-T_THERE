import { chromium, devices } from 'playwright';
const iPhone = devices['iPhone 13'];
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const ctx = await browser.newContext({
  ...iPhone,
  viewport: { width: 844, height: 390 },      // landscape phone
  screen: { width: 844, height: 390 },
  isMobile: true, hasTouch: true, deviceScaleFactor: 2
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
page.on('console', m => { if (m.type()==='error') { errs.push(m.text()); console.log('CONSOLE-ERR', m.text()); } });
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 120000 });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => ({
  touchClass: document.body.classList.contains('touch'),
  isTouch: window.__game.isTouch,
  quality: window.__game.qualityName,
  engineQuality: window.__game.engine.qualityName,
  post: window.__game.engine.quality.post,
  ls: localStorage.getItem('rnt_settings'),
  buttons: document.querySelectorAll('.tbtn').length,
  touchUIHidden: document.getElementById('touchUI').classList.contains('hidden'),
  promptKey: document.querySelector('#prompt kbd').textContent
}));
console.log('device:', JSON.stringify(info));
await page.screenshot({ path: 'test/m-menu.png' });

// start via tap
await page.tap('.mbtn[data-act="new"]');
await page.waitForTimeout(2500);
const started = await page.evaluate(() => ({
  state: window.__game.state,
  touchUI: !document.getElementById('touchUI').classList.contains('hidden'),
  hud: !document.getElementById('hud').classList.contains('hidden')
}));
console.log('started:', JSON.stringify(started));
await page.screenshot({ path: 'test/m-game.png' });
console.log('ERRORS', errs.length);
await browser.close();
