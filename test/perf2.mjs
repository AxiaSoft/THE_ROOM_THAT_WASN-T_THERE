import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
await p.goto('http://127.0.0.1:8080/');
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 60000 });
await p.click('.mbtn[data-act="new"]');
await p.waitForTimeout(1200);
const r = await p.evaluate(() => {
  const g = window.__game;
  const info = g.engine.renderer.info;
  info.autoReset = false;
  const rows = [];
  const spots = [
    ['street', { x: 0, y: 0.1, z: 13 }, 0],
    ['lobby', { x: 0, y: 0.1, z: 9 }, 0],
    ['corridor-f2', { x: 0, y: 7.2, z: 4 }, 0],
    ['apt12', { x: 3.5, y: 7.25, z: -4.5 }, 0],
    ['basement', { x: -1.0, y: -3.5, z: 0 }, 0],
    ['corridor-f4', { x: 0, y: 14.4, z: 2 }, 0]
  ];
  for (const [name, pos, yaw] of spots) {
    g.player.setPosition(pos, yaw);
    g.player.applyCamera();
    g.camera.updateMatrixWorld(true);
    g.scene.updateMatrixWorld(true);
    info.reset();
    g.engine.renderer.render(g.scene, g.camera);
    rows.push({ name, calls: info.render.calls, tris: info.render.triangles });
  }
  return { rows, geoms: info.memory.geometries, tex: info.memory.textures, programs: info.programs.length, lights: g.scene.children.length };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
