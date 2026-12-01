import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
page.on('console', m => { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE-ERR', m.text()); } });
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(1200);

const log = await page.evaluate(async () => {
  const g = window.__game;
  const out = [];
  const say = (m) => out.push(m);
  const findEntry = (sub) => {
    for (const e of g.interaction.entries.values()) {
      let l = '';
      try { l = e.label() || ''; } catch (err) {}
      if (l.toLowerCase().includes(sub.toLowerCase())) return e;
    }
    return null;
  };
  const use = (sub) => {
    const e = findEntry(sub);
    if (!e) { say(`  !! MISSING interactable: ${sub}`); return false; }
    try { e.onUse(); return true; } catch (err) { say(`  !! ERROR in ${sub}: ${err.message}`); return false; }
  };
  const tp = (x,y,z,yaw=0) => { g.player.setPosition({x,y,z}, yaw); g.player.velocity.set(0,0,0); g.player.vy=0; };
  const tick = (sec) => { for (let i=0;i<Math.round(sec*60);i++) { g.story.update(1/60); g.physics.step(1/60); } };
  const state = () => `ch=${g.story.chapter} inv=[${g.inventory.items.join(',')}]`;
  const doors = (id) => g.building.doorList.find(d => d.id === id);

  // ---------- CHAPTER 1 ----------
  say('== CH1: arrival ==');
  tp(0, 0.1, 13.6, 0);
  say('  chapter before entering: ' + g.story.chapter);
  use('Front door');
  tp(0, 0.1, 10.5, 0);
  tick(0.5);
  say('  entered flag=' + g.story.flags.enteredBuilding + ' ' + state());
  // reception
  tp(-4.0, 0.1, 9.8, Math.PI);
  use('Reception desk');
  use('Key on a plastic tag');
  say('  after desk: ' + state());
  say('  objective: ' + document.getElementById('objText').textContent);

  // ---------- up to apartment 12 ----------
  say('== CH1/2: apartment 12 ==');
  tp(0.4, 7.2, -3.2, 0);
  const d12 = doors('door_12');
  say('  door12 locked=' + d12.locked);
  use('Open Apartment 12');
  tp(2.6, 7.25, -4.5, 0);
  tick(0.4);
  say('  apt12Entered=' + g.story.flags.apt12Entered + ' ' + state());

  // photos + letter + cassette
  use('Photograph \u2014 summer');
  use('Bedside drawers');
  use('Photograph \u2014 birthday');
  use('Photograph \u2014 corridor');
  use('Letter');
  use('Cassette tape');
  say('  items: ' + state());

  // cabinet with code
  use('Cabinet');
  say('  lock modal open=' + (document.getElementById('lock').classList.contains('hidden') === false));
  g.ui.lockValue = [9,9,9];
  g.ui.tryLock();
  say('  wrong code msg=' + document.getElementById('lockMsg').textContent);
  g.ui.lockValue = [4,7,2];
  g.ui.tryLock();
  say('  right code msg=' + document.getElementById('lockMsg').textContent + ' cabinetOpen=' + g.story.flags.cabinetOpen);
  g.ui.closeLock();
  use('Heavy iron key');
  use('Index card');
  say('  key19 taken ' + state());
  tick(7);
  use('Folded note');
  say('  note -> ' + state() + ' objective=' + document.getElementById('objText').textContent);
  g.ui.closeReader();

  // ---------- CHAPTER 3: fuse + power + tape ----------
  say('== CH3: basement ==');
  use('Bathroom cabinet');
  say('  fuse in inventory=' + g.inventory.has('fuse'));
  tp(-1.5, -3.5, 0.0, Math.PI/2);
  use('Fuse box');
  say('  power=' + g.story.flags.powerOn);
  use('Crowbar');
  use('Tape player');
  say('  cassette modal=' + !document.getElementById('cassette').classList.contains('hidden'));
  g.ui.playCassette();
  await new Promise(r => setTimeout(r, 600));
  g.ui.finishCassette();
  g.ui.closeCassette();
  say('  tapePlayed=' + g.story.flags.tapePlayed + ' ' + state());

  // ---------- CHAPTER 4: knock sequence ----------
  say('== CH4: knock sequence ==');
  use('Knock on Apartment 12');   // wrong door -> resets
  say('  wrong knock progress=' + g.story.knockProgress);
  tp(0, 3.6, -4.5, 0); use('Knock on Apartment 4');
  say('  k1=' + g.story.knockProgress);
  tp(0, 7.2, -1.5, 0); use('Knock on Apartment 11');
  say('  k2=' + g.story.knockProgress);
  tp(0, 10.8, 3.0, 0); use('Knock on Apartment 14');
  say('  k3=' + g.story.knockProgress);
  tp(0, 10.8, -4.5, 0); use('Knock on Apartment 18');
  say('  k4=' + g.story.knockProgress + ' knockDone=' + g.story.flags.knockDone);
  tick(2);
  say('  sealedWall opened=' + g.building.sealedWall.opened);

  // ---------- floor 4 + apartment 19 ----------
  say('== CH5: fourth floor ==');
  tp(0, 14.4, -6.2, 0);
  const d19 = doors('door_19');
  say('  door19 locked=' + d19.locked);
  use('Unlock Apartment 19');
  say('  door19 open=' + d19.isOpen);
  tp(0, 14.45, -3.0, Math.PI); tick(0.5);
  say('  apt19Entered=' + g.story.flags.apt19Entered + ' ' + state());
  use('Small silver locket');
  use('Crayon drawing');
  use('Birthday card');
  say('  memories=' + JSON.stringify(g.story.flags.memories) + ' ' + state());

  // ---------- CHAPTER 6: the wall ----------
  say('== CH6: behind the wall ==');
  tp(-5.0, 14.45, 6.6, Math.PI);
  use('A wall that does not sound like a wall');
  say('  wallOpened=' + g.story.flags.wallOpened);
  tick(2.5);
  say('  guest active=' + g.guest.active + ' mode=' + g.guest.mode);

  // ending choice
  g.story.onGuestInteract();
  await new Promise(r => setTimeout(r, 300));
  const btns = [...document.querySelectorAll('#chooseActions .btn')];
  say('  choices=' + btns.map(b => b.textContent).join('|'));
  btns[0].click();
  await new Promise(r => setTimeout(r, 2400));
  say('  ending flags=' + g.story.flags.ending);
  say('  ending screen=' + !document.getElementById('ending').classList.contains('hidden') + ' title=' + document.getElementById('endTitle').textContent);
  return out.join('\n');
});
console.log(log);
console.log('ERRORS:', errs.length);
await page.screenshot({ path: 'test/ending.png' });
await browser.close();
