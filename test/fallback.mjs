import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
await p.addInitScript(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (String(type).includes('webgl')) return null;
    return orig.call(this, type, ...rest);
  };
});
await p.goto('http://127.0.0.1:8080/');
await p.waitForTimeout(2500);
const r = await p.evaluate(() => ({
  fatal: !document.getElementById('fatal').classList.contains('hidden'),
  text: document.getElementById('fatalMsg').textContent.trim().slice(0, 200),
  loadingHidden: document.getElementById('loading').classList.contains('hidden')
}));
console.log(JSON.stringify(r, null, 1));
await p.screenshot({ path: 'test/fatal.png' });
await b.close();
