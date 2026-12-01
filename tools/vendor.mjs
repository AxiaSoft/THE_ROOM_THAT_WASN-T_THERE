/**
 * Copies the third-party ES modules the game imports into `vendor/`, so the
 * plain source tree in this repository can be served by any static host —
 * including GitHub Pages, which just publishes the repo as-is.
 *
 *   npm run vendor      # regenerate vendor/ after upgrading three or rapier
 *
 * index.html carries an <import map> that points the bare specifiers
 * ("three", "three/examples/jsm/…", "@dimforge/rapier3d-compat") at these
 * files. Browsers cannot resolve bare specifiers on their own, which is why
 * the un-vendored page sat on the loading screen forever.
 *
 * Only the three/examples/jsm modules the game actually reaches are copied:
 * the whole `postprocessing/` folder drags in passes that need files we would
 * otherwise have to ship as well. The import graph is resolved here instead.
 */
import {
  cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const OUT = join(ROOT, 'vendor');
const NM = join(ROOT, 'node_modules');
const JSM = join(NM, 'three/examples/jsm');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function need(file) {
  if (!existsSync(file)) {
    console.error(`\n[vendor] missing ${relative(ROOT, file)}\n[vendor] run \`npm install\` first.\n`);
    process.exit(1);
  }
  return file;
}

/* ------------------------------------------------------------------ */
/*  the game's own source tells us what is needed                      */
/* ------------------------------------------------------------------ */
const bare = new Set();
const jsm = new Set();
for (const file of walk(SRC).filter((f) => f.endsWith('.js'))) {
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    if (spec.startsWith('.') || spec.startsWith('/') || /^[a-z]+:/i.test(spec)) continue;
    if (spec === 'three' || spec === '@dimforge/rapier3d-compat') bare.add(spec);
    else if (spec.startsWith('three/examples/jsm/')) jsm.add(spec.slice('three/examples/jsm/'.length));
    else {
      console.error(`[vendor] unsupported bare specifier "${spec}" — add it to tools/vendor.mjs`);
      process.exit(1);
    }
  }
}

/* walk the three/examples/jsm dependency graph */
const queue = [...jsm];
while (queue.length) {
  const rel = queue.shift();
  const code = readFileSync(need(join(JSM, rel)), 'utf8');
  for (const m of code.matchAll(/from\s*['"](\.[^'"]+)['"]/g)) {
    const dep = relative(JSM, resolve(dirname(join(JSM, rel)), m[1])).split(sep).join('/');
    if (!jsm.has(dep)) { jsm.add(dep); queue.push(dep); }
  }
}

/* ------------------------------------------------------------------ */
/*  copy, then fix bare imports inside the copied files                */
/* ------------------------------------------------------------------ */
rmSync(OUT, { recursive: true, force: true });

const THREE_DEST = join(OUT, 'three/three.module.min.js');
const RAPIER_DEST = join(OUT, 'rapier/rapier.es.js');

mkdirSync(dirname(THREE_DEST), { recursive: true });
mkdirSync(dirname(RAPIER_DEST), { recursive: true });
cpSync(need(join(NM, 'three/build/three.module.min.js')), THREE_DEST);
cpSync(need(join(NM, '@dimforge/rapier3d-compat/rapier.es.js')), RAPIER_DEST);

const THREE_URL = new URL('three/three.module.min.js', `file://${OUT}${sep}`).href;
void THREE_URL;

for (const rel of jsm) {
  const dest = join(OUT, 'three/examples/jsm', rel);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(join(JSM, rel), dest);

  /* three's examples import the bare "three"; keep them pointing at our copy.
     The import map would cover this too, but rewriting keeps the files usable
     on their own and catches typos early. */
  const up = relative(dirname(dest), join(OUT, 'three')).split(sep).join('/') + '/';
  const code = readFileSync(dest, 'utf8').replace(
    /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])three\2/g,
    (_m, kw, q) => `${kw}${q}${up}three.module.min.js${q}`
  );
  writeFileSync(dest, code);
}

/* ------------------------------------------------------------------ */
/*  report                                                             */
/* ------------------------------------------------------------------ */
const files = walk(OUT);
const bytes = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`[vendor] bare specifiers: ${[...bare].join(', ')}`);
console.log(`[vendor] three examples:  ${[...jsm].sort().join(', ')}`);
console.log(`[vendor] ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
