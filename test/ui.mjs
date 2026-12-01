import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'test/ui-menu.png' });
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const g = window.__game;
  g.story.started = false;
  for (const it of ['key12','key19','photoA','photoC','letter','cassette','noteNeighbor','locket','crowbar','fuse']) g.inventory.add(it);
  g.ui.toggleInventory();
});
await page.waitForTimeout(600);
await page.screenshot({ path: 'test/ui-inventory.png' });
await page.evaluate(() => { const g = window.__game; g.ui.toggleInventory(); g.ui.readDoc('letter'); });
await page.waitForTimeout(500);
await page.screenshot({ path: 'test/ui-reader.png' });
await page.evaluate(() => { const g = window.__game; g.ui.closeReader(); g.ui.openCassette({ label: 'SIDE A \u2014 "FOR THE BOY"', lines: [
    { t: 0.3, text: 'Saman. If you are hearing this, you came back.' },
    { t: 2.6, text: 'I could not keep the door shut forever.' },
    { t: 4.9, text: 'Count them the way I taught you \u2014 four, eleven, fourteen, eighteen.', hint: true },
    { t: 7.4, text: 'Do not answer him if he knocks back.' } ] });
  g.ui.playCassette(); });
await page.waitForTimeout(500);
await page.screenshot({ path: 'test/ui-cassette.png' });
await page.evaluate(() => { const g = window.__game; g.ui.closeCassette(); g.pause(); });
await page.waitForTimeout(400);
await page.screenshot({ path: 'test/ui-pause.png' });
await page.evaluate(() => { const g = window.__game; g.ui.closePause(); g.ui.openSettings(true); });
await page.waitForTimeout(400);
await page.screenshot({ path: 'test/ui-settings.png' });
console.log('ERRORS', errs.length, errs.slice(0,3));
await browser.close();
