/**
 * Shared settings for the browser tests.
 *
 * Every test used to hard-code `chromium.launch({ args: [...] })` and
 * `http://127.0.0.1:8080/`, which meant they only ran on a machine whose
 * Playwright had downloaded its own browser. These helpers let the same tests
 * run against a system Chromium and a server on another port:
 *
 *   URL=http://127.0.0.1:8095/ CHROME_PATH=/path/to/chrome node test/doors.mjs
 */
import { chromium } from 'playwright';

export const URL = process.env.URL || 'http://127.0.0.1:8080/';
export const CHROME = process.env.CHROME_PATH;

export const ARGS = [
  '--no-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-gpu-sandbox',
  '--ignore-gpu-blocklist',
  '--enable-webgl',
  '--disable-dev-shm-usage'
];

export function launch(extra = {}) {
  return chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: ARGS, ...extra });
}

/** wait until the main menu is on screen (or the fatal screen, which fails loudly) */
export async function waitForMenu(page, timeout = 120000) {
  await page.waitForFunction(() => {
    const menu = document.getElementById('menu');
    const fatal = document.getElementById('fatal');
    return (menu && !menu.classList.contains('hidden')) ||
           (fatal && !fatal.classList.contains('hidden'));
  }, { timeout }).catch(() => {});
  const fatal = await page.evaluate(() => {
    const f = document.getElementById('fatal');
    return f && !f.classList.contains('hidden') ? document.getElementById('fatalMsg').textContent : null;
  });
  if (fatal) throw new Error('the game failed to start: ' + fatal);
}
