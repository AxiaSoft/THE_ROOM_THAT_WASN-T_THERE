import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const p = await b.newPage({ viewport: { width: 900, height: 520 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://127.0.0.1:8080/');
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await p.click('.mbtn[data-act="new"]');
await p.waitForTimeout(900);
// make progress, then save & quit to menu
await p.evaluate(() => {
  const g = window.__game;
  g.inventory.add('key12'); g.inventory.add('letter');
  g.story.chapter = 3; g.story.flags.enteredBuilding = true; g.story.flags.apt12Entered = true; g.story.flags.powerOn = true;
  g.player.setPosition({ x: 2.6, y: 7.25, z: -4.5 }, 0.4);
  g.checkpoint('final');
});
await p.waitForTimeout(400);
await Promise.all([
  p.waitForNavigation({ timeout: 60000 }).catch(() => {}),
  p.evaluate(() => window.__game.saveAndQuit())
]);
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 90000 });
await p.waitForTimeout(1200);
const menuState = await p.evaluate(() => ({
  menu: !document.getElementById('menu').classList.contains('hidden'),
  cont: !document.querySelector('.mbtn[data-act="continue"]').disabled
}));
console.log('back at menu=', menuState.menu, 'continue enabled=', menuState.cont);
await p.click('.mbtn[data-act="continue"]');
await p.waitForTimeout(1500);
const restored = await p.evaluate(() => {
  const g = window.__game;
  return { state: g.state, ch: g.story.chapter, inv: g.inventory.items.join(','), pos: `${g.player.position.x.toFixed(1)},${g.player.position.y.toFixed(1)},${g.player.position.z.toFixed(1)}`, obj: document.getElementById('objText').textContent, power: g.story.flags.powerOn };
});
console.log('restored:', JSON.stringify(restored));
// delete save
await p.evaluate(() => window.__game.pause());
await p.waitForTimeout(300);
await p.evaluate(() => window.__game.ui.openSettings(true));
await p.waitForTimeout(200);
await p.click('#setWipe');
await p.waitForTimeout(600);
const afterDelete = await p.evaluate(async () => (await window.__game.save.load()) === null);
console.log('save deleted =', afterDelete, 'ERRORS', errs.length);
await b.close();
