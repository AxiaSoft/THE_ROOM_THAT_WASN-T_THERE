import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const ua = 'Mozilla/5.0 (Linux; Android 11; SM-A105F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
for (const [w, h, name] of [[568, 320, 'se-landscape'], [320, 568, 'se-portrait']]) {
  const dev = { viewport: { width: w, height: h }, screen: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: ua };
  const ctx = await b.newContext(dev);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8080/');
  await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 120000 });
  await p.waitForTimeout(1400);
  await p.screenshot({ path: `test/m-${name}-menu.png` });
  await p.tap('.mbtn[data-act="new"]');
  await p.waitForTimeout(2400);
  await p.screenshot({ path: `test/m-${name}-game.png` });
  const fit = await p.evaluate(() => {
    const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const overlap = (a, c) => a && c && !(a.x + a.w < c.x || c.x + c.w < a.x || a.y + a.h < c.y || c.y + c.h < a.y);
    const prompt = r('prompt'), right = r('touchRight'), top = r('touchTop'), obj = r('objective'), sub = r('subtitle');
    return {
      touchButtons: r('touchRight'), topRight: r('touchTop'),
      rightOverlapsTop: overlap(right, top),
      topOverlapsObjective: overlap(top, obj),
      promptOverlapsButtons: overlap(prompt, right),
      subtitleOverlapsButtons: overlap(sub, right),
      hScroll: document.documentElement.scrollWidth > window.innerWidth
    };
  });
  console.log(name, JSON.stringify(fit), 'errors', errs.length);
  await ctx.close();
}
await b.close();
