/**
 * Mobile UI regression test — the pockets panel that would not close.
 *
 * On a phone the floating touch buttons are hidden while a full-screen panel is
 * up (they used to sit on top of it and swallow taps), and the only way out was
 * a physical Escape key. So: open POCKETS on a touch device and the panel
 * stayed there forever — no backdrop tap, no second press, nothing.
 *
 * This drives the real touch layer and asserts every escape route works:
 *   - the CLOSE button in the panel header
 *   - a tap on the dimmed backdrop
 *   - the POCKETS button acting as a toggle
 *   - a tap on the panel itself leaving it open (no accidental dismissal)
 *   - the floating controls coming back once the panel is gone
 *
 *   node test/mobile-ui.mjs [url]
 */
import { devices } from 'playwright';
import { URL as TEST_URL, launch, waitForMenu } from './env.mjs';

const URL = process.argv[2] || TEST_URL;

const browser = await launch();
const ctx = await browser.newContext({
  ...devices['Pixel 7'],
  isMobile: true,
  hasTouch: true
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(URL, { waitUntil: 'load' });
await waitForMenu(page);
await page.tap('#menuNav .mbtn[data-act="new"]');
await page.waitForTimeout(2500);

const state = () => page.evaluate(() => ({
  modal: window.__game.ui.state.modal,
  inventoryUp: !document.getElementById('inventory').classList.contains('hidden'),
  touchVisible: !document.getElementById('touchUI').classList.contains('hidden')
}));

const problems = [];
const expectClosed = (label, s) => {
  if (s.modal !== null || s.inventoryUp) {
    problems.push(`${label}: pockets still open (modal=${s.modal})`);
  }
  if (!s.touchVisible) {
    problems.push(`${label}: touch controls did not come back`);
  }
};
const expectOpen = (label, s) => {
  if (s.modal !== 'inventory' || !s.inventoryUp) {
    problems.push(`${label}: pockets should be open (modal=${s.modal})`);
  }
};

/* ---------------------------------------------------------------- */
if (!(await page.evaluate(() => window.__game.isTouch))) {
  problems.push('device was not detected as a touch device');
}

const openViaButton = async () => {
  /* the floating buttons are hidden whenever a panel is up, so make sure we
     start from a clean state instead of tapping something that is not there */
  if ((await state()).modal) {
    await page.evaluate(() => {
      if (window.__game.ui.state.modal === 'inventory') window.__game.ui.closeInventory();
      if (window.__game.ui.state.modal === 'reader') window.__game.ui.closeReader();
    });
    await page.waitForTimeout(500);
  }
  await page.locator('.tbtn[data-act="pockets"]').tap();
  await page.waitForTimeout(700);
};

/* 1. the CLOSE button */
await openViaButton();
expectOpen('open, CLOSE button', await state());
await page.screenshot({ path: 'test/shot-mobile-pockets.png', timeout: 120000 }).catch(() => {});
await page.locator('#inventory .inv-close').tap();
await page.waitForTimeout(700);
expectClosed('CLOSE button', await state());

/* 2. tapping the dim backdrop */
await openViaButton();
const box = await page.evaluate(() => {
  const r = document.querySelector('#inventory .inv-wrap').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight };
});
const bx = box.x / 2;
const by = box.y / 2;
if (box.x < 24 || box.y < 24) {
  problems.push(`backdrop is only ${Math.round(box.x)}x${Math.round(box.y)} px — too thin to tap`);
} else {
  await page.touchscreen.tap(bx, by);
  await page.waitForTimeout(700);
  expectClosed('tap on backdrop', await state());
}

/* 3. a tap on the panel itself must not dismiss it */
await openViaButton();
await page.touchscreen.tap(box.x + box.w / 2, box.y + box.h / 2);
await page.waitForTimeout(600);
expectOpen('tap inside panel', await state());
await page.locator('#inventory .inv-close').tap();
await page.waitForTimeout(600);

/* 4. the POCKETS button as a toggle: opening the panel hides the floating
      buttons, so drive the same handler the button calls */
await page.evaluate(() => window.__game.ui.openInventory());
await page.waitForTimeout(400);
expectOpen('manual open', await state());
await page.evaluate(() => {
  const t = window.__game.touchUI;
  t.press('pockets');
});
await page.waitForTimeout(600);
expectClosed('POCKETS toggled while open', await state());

await browser.close();

/* ---------------------------------------------------------------- */
for (const e of errors) problems.push(`page error: ${e}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error('  • ' + p);
  process.exit(1);
}
console.log('OK — the pockets panel opens and closes by every route on a touch device');
