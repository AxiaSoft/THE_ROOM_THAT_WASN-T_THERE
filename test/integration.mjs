import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
page.on('console', m => { if (m.type()==='error') { errs.push(m.text()); console.log('CONSOLE-ERR', m.text()); } });
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await page.click('.mbtn[data-act="new"]');
await page.waitForTimeout(1000);

const out = await page.evaluate(async () => {
  const g = window.__game;
  const log = [];
  const say = (m) => log.push(m);
  const tp = (x,y,z,yaw,pitch=0) => { g.player.setPosition({x,y,z}, yaw); g.player.pitch = pitch; g.player.velocity.set(0,0,0); g.player.vy=0; g.player.applyCamera(); g.camera.updateMatrixWorld(true); };

  // ---------- 1. real raycast interaction ----------
  tp(-4.4, 0.1, 9.9, 0, -0.55);
  let fired = false;
  g.input.pressed = (c) => (c === 'KeyE' && !fired) ? (fired = true) : false;
  g.interaction.update();
  const promptText = document.getElementById('promptText').textContent;
  say('prompt at desk = "' + promptText + '" visible=' + document.getElementById('prompt').classList.contains('show'));
  g.interaction.update();
  say('desk opened -> key entry present=' + [...g.interaction.entries.values()].some(e => { try { return e.label().includes('Key on a plastic'); } catch(e){ return false; } }));

  // ---------- 2. guest behaviour ----------
  tp(0, 7.2, 5.0, Math.PI);   // face +z? forward = -sin(pi),0,-cos(pi) = (0,0,1)
  g.guest.spawn({ x: 0, y: 7.2, z: 8.5 }, { mode: 'vanish', facing: 0 });
  for (let i=0;i<30;i++) { g.guest.update(1/60); }
  say('guest after looking at it (0.5s): active=' + g.guest.active + ' dread=' + g.guest.dread.toFixed(2));
  g.player.yaw = Math.PI; // now look the other way
  for (let i=0;i<60;i++) { g.player.applyCamera(); g.camera.updateMatrixWorld(true); g.guest.update(1/60); }
  say('guest after looking away (1s): active=' + g.guest.active + ' reason=' + g.guest.despawnReason);

  // ---------- 3. save round-trip ----------
  g.inventory.add('key12'); g.inventory.add('crowbar');
  g.story.chapter = 4; g.story.flags.powerOn = true;
  g.checkpoint('test');
  const loaded = await g.save.load();
  say('save loaded: ch=' + loaded.chapter + ' inv=' + loaded.inventory.length + ' doors=' + loaded.doors.length + ' pos=' + (loaded.player ? 'yes' : 'no'));

  // ---------- 4. doors persist ----------
  const d11 = g.building.doorList.find(d => d.id === 'door_11');
  d11.locked = false; d11.open();
  g.checkpoint('doors');
  const l2 = await g.save.load();
  const d11saved = l2.doors.find(d => d.id === 'door_11');
  say('door11 saved: locked=' + d11saved.locked + ' open=' + d11saved.open);

  // ---------- 5. pause / settings ----------
  g.pause();
  say('pause overlay=' + !document.getElementById('pause').classList.contains('hidden') + ' state=' + g.state);
  g.ui.openSettings(true);
  say('settings overlay=' + !document.getElementById('settings').classList.contains('hidden'));
  document.getElementById('sMaster').value = 40;
  document.getElementById('sMaster').dispatchEvent(new Event('input'));
  say('master volume applied=' + g.audio.volumes.master);
  g.ui.closeSettings();
  g.resumeFromPause();
  say('resumed state=' + g.state);

  // ---------- 6. ending ----------
  g.story.triggerEnding('remember');
  for (let i=0;i<180;i++) g.story.update(1/60);
  say('ending state=' + g.state + ' screen=' + !document.getElementById('ending').classList.contains('hidden') + ' title=' + document.getElementById('endTitle').textContent);

  // ---------- 7. inventory UI ----------
  g.ui.showEnding && null;
  return log.join('\n');
});
console.log(out);
console.log('ERRORS:', errs.length);
await browser.close();
