import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(600);
const result = await page.evaluate(() => {
  const g = window.__game;
  const keys = new Set();
  const stub = { consumeMouse: () => ({dx:0,dy:0}), isDown: c => keys.has(c), pressed: () => false };
  const tp = (x,y,z,yaw=0) => { g.player.setPosition({x,y,z},yaw); g.player.velocity.set(0,0,0); g.player.vy=0; };
  const P = () => [+g.player.position.x.toFixed(2), +g.player.position.y.toFixed(2), +g.player.position.z.toFixed(2)];
  const walk = (key, sec) => { keys.clear(); keys.add(key); const n=Math.round(sec*60); for(let i=0;i<n;i++){g.player.update(1/60,stub);g.physics.step(1/60);} keys.clear(); return P(); };
  const out = {};

  // lobby -> north corridor
  tp(0, 0, 9, 0);
  out.lobby_north = walk('KeyW', 6);

  // stairs: approach, climb left leg, cross landing, climb right leg to floor 1
  tp(-0.75, 0, -6.5, 0);
  out.stairA_top = walk('KeyW', 6);
  out.stairLanding = walk('KeyW', 1.2);
  out.crossRight = walk('KeyD', 1.0);
  out.stairB_up = walk('KeyS', 5);

  // floor 1 corridor: from stairwell south to the end
  tp(0.75, 3.6, -7.0, 0);
  out.f1_corridor = walk('KeyS', 8);

  // apartment 12 entry
  const d12 = g.building.doorList.find(d => d.id === 'door_12');
  if (!d12.isOpen) g.story.onDoorUse(d12);
  tp(0.4, 7.2, -4.5, -Math.PI / 2);
  out.enter_apt12 = walk('KeyW', 2.5);
  out.inside_apt12 = walk('KeyW', 3);

  // third floor sealed wall blocks the fourth floor
  tp(-0.75, 10.8, -6.6, 0);
  out.f3_blocked = walk('KeyW', 4);

  // open the sealed wall, then climb to the 4th floor
  g.story.openSealedWall();
  for (let i=0;i<200;i++) { g.story.update(1/60); }
  out.f3_after_open = walk('KeyW', 6);
  out.f4_landing = walk('KeyW', 1.2);
  out.f4_landing2 = walk('KeyD', 1.0);
  out.f4_up = walk('KeyS', 5);

  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
