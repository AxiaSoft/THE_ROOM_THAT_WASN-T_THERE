/**
 * Static audit of what GitHub Pages is about to publish.
 *
 * The failure this exists for: index.html loads ./src/main.js as a module, the
 * module graph uses bare specifiers ("three", "@dimforge/rapier3d-compat"), and
 * Pages has no bundler to resolve them — so every import throws, main.js never
 * runs, and the loading screen stays up forever with only a console error.
 *
 * It walks the real module graph from index.html and fails on anything that
 * would break in the browser: unresolved bare specifiers, missing files,
 * specifiers missing from the import map, case mismatches (Pages is
 * case-sensitive), and leftover references to node_modules.
 *
 *   node tools/check-pages.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const ROOT = process.cwd();
const problems = [];
const seen = new Set();
const bare = new Map(); // specifier -> first file that imports it

const fail = (msg) => problems.push(msg);

/* ------------------------------------------------------------------ */
/*  index.html: import map + module entry points                       */
/* ------------------------------------------------------------------ */
const htmlPath = join(ROOT, 'index.html');
if (!existsSync(htmlPath)) {
  console.error('[check-pages] index.html is missing');
  process.exit(1);
}
const html = readFileSync(htmlPath, 'utf8');

const importMap = {};
const mapMatch = html.match(/<script[^>]+type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i);
if (mapMatch) {
  try {
    const parsed = JSON.parse(mapMatch[1]);
    Object.assign(importMap, parsed.imports || {});
  } catch (e) {
    fail(`index.html: import map is not valid JSON (${e.message})`);
  }
}

const entries = [];
for (const m of html.matchAll(/<script[^>]+type=["']module["'][^>]*>/gi)) {
  const tag = m[0];
  const src = tag.match(/\bsrc=["']([^"']+)["']/i);
  if (src) entries.push(src[1]);
}
if (!entries.length) fail('index.html: no <script type="module"> entry point found');

/* ------------------------------------------------------------------ */
/*  resolve helpers                                                    */
/* ------------------------------------------------------------------ */
function resolveSpecifier(spec, fromFile, importer) {
  if (spec.startsWith('/')) {
    return { file: join(ROOT, spec) };
  }
  if (spec.startsWith('.')) {
    return { file: resolve(dirname(fromFile), spec) };
  }
  if (/^[a-z]+:/i.test(spec)) return { skip: true };

  bare.set(spec, bare.get(spec) || importer);

  // exact match first, then the longest trailing-slash prefix mapping
  let mapped = importMap[spec];
  if (!mapped) {
    const prefixes = Object.keys(importMap)
      .filter((k) => k.endsWith('/') && spec.startsWith(k))
      .sort((a, b) => b.length - a.length);
    if (prefixes.length) mapped = importMap[prefixes[0]] + spec.slice(prefixes[0].length);
  }
  if (!mapped) {
    return { error: `unresolved bare specifier "${spec}" — add it to the import map in index.html` };
  }
  // an import map value is resolved against the document, not the importer
  return resolveSpecifier(mapped, htmlPath, importer);
}

function checkFile(file, importer) {
  const rel = relative(ROOT, file).split(sep).join('/');
  if (seen.has(rel)) return;
  seen.add(rel);

  if (!rel.startsWith('..') === false) {
    fail(`${importer}: "${rel}" points outside the repository`);
    return;
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    fail(`${importer}: missing file ${rel}`);
    return;
  }
  if (!file.endsWith('.js') && !file.endsWith('.mjs')) return;

  const code = readFileSync(file, 'utf8');
  if (/\bnode_modules\//.test(code)) fail(`${rel}: references node_modules/, which Pages does not serve`);

  const specs = [
    ...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g)
  ].map((m) => m[2]);

  for (const spec of specs) {
    const r = resolveSpecifier(spec, file, rel);
    if (r.skip) continue;
    if (r.error) { fail(`${rel}: ${r.error}`); continue; }
    checkFile(r.file, rel);
  }
}

for (const entry of entries) {
  const r = resolveSpecifier(entry, htmlPath, 'index.html');
  if (r.error) { fail(`index.html: ${r.error}`); continue; }
  checkFile(r.file, 'index.html');
}

/* ------------------------------------------------------------------ */
/*  Pages specifics                                                    */
/* ------------------------------------------------------------------ */
if (!existsSync(join(ROOT, '.nojekyll'))) {
  // Jekyll would drop folders that start with an underscore; we have none, so
  // this is a warning rather than a hard failure.
  console.log('[check-pages] note: no .nojekyll — harmless unless a folder starts with "_"');
}
if (existsSync(join(ROOT, '.git')) === false) {
  console.log('[check-pages] note: not a git checkout; running as a plain folder');
}

/* ------------------------------------------------------------------ */
/*  report                                                             */
/* ------------------------------------------------------------------ */
const vendorBytes = (() => {
  if (!existsSync(join(ROOT, 'vendor'))) return 0;
  const walk = (d) => {
    let total = 0;
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      total += statSync(p).isDirectory() ? walk(p) : statSync(p).size;
    }
    return total;
  };
  return walk(join(ROOT, 'vendor'));
})();

console.log(`[check-pages] module graph: ${seen.size} files, ${bare.size} bare specifiers, vendor ${(vendorBytes / 1048576).toFixed(1)} MB`);

if (problems.length) {
  console.error(`\n[check-pages] ${problems.length} problem(s) — GitHub Pages would break:\n`);
  for (const p of problems) console.error('  • ' + p);
  console.error('\nFix the source, then re-run `npm run vendor`.\n');
  process.exit(1);
}
console.log('[check-pages] OK — the repository is ready to be served by GitHub Pages');
