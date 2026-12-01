import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 } });
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://127.0.0.1:8080/');
await p.waitForFunction(() => !document.getElementById('menu').classList.contains('hidden'), { timeout: 90000 });
await p.click('.mbtn[data-act="new"]');
await p.waitForTimeout(1200);
const out = await p.evaluate(() => {
  const g = window.__game;
  const rows = [];
  const seen = new Map();
  let empty = 0, dupes = [];
  for (const e of g.interaction.entries.values()) {
    let label = '';
    try { label = (e.label && e.label()) || ''; } catch (err) { label = '[ERR ' + err.message + ']'; }
    if (!label) empty++;
    const v = new (window.__game.engine.scene.constructor === Object ? Object : Object)();
    const pos = e.object.getWorldPosition(new (e.object.position.constructor)());
    const key = `${pos.x.toFixed(1)},${pos.y.toFixed(1)},${pos.z.toFixed(1)}`;
    if (seen.has(key)) dupes.push(label + ' @ ' + key + ' (also: ' + seen.get(key) + ')');
    else seen.set(key, label);
    rows.push({ label, key, radius: e.radius });
  }
  const radii = rows.map(r => r.radius);
  return {
    total: rows.length, empty, dupes,
    radiusMin: Math.min(...radii), radiusMax: Math.max(...radii),
    noRadius: rows.filter(r => !r.radius).length,
    labels: rows.map(r => r.label)
  };
});
console.log('total', out.total, 'empty labels', out.empty, 'radius', out.radiusMin, '-', out.radiusMax, 'missing radius', out.noRadius);
console.log('duplicate positions:', out.dupes.length); out.dupes.slice(0,5).forEach(d => console.log('  ', d));
console.log('all labels:'); console.log(out.labels.join(' | '));
await b.close();
