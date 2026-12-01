import { chromium, devices } from 'playwright';
import { URL as TEST_URL, launch, waitForMenu } from './env.mjs';
const b = await launch();
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(TEST_URL);
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await p.waitForTimeout(1500);
const before = await p.evaluate(() => {
  const a = window.__game.audio;
  return { ctx: a.ctx ? a.ctx.state : 'none', ready: a.ready, started: a.started };
});
await p.click('.mbtn[data-act="new"]');
await p.waitForTimeout(2000);
const after = await p.evaluate(() => {
  const a = window.__game.audio;
  return { ctx: a.ctx ? a.ctx.state : 'none', ready: a.ready, started: a.started, bus: !!a.master, sounds: Object.keys(a.buffers || {}).length };
});
console.log('before start:', JSON.stringify(before));
console.log('after start: ', JSON.stringify(after));
await b.close();
