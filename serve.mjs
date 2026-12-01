/**
 * Tiny static server for THE ROOM THAT WASN'T THERE.
 *
 * It serves the repository root exactly the way GitHub Pages does, so what you
 * see on localhost is what you get on axiasoft.github.io. No build step: the
 * page loads ./src/main.js and an import map in index.html points the bare
 * module specifiers at ./vendor (regenerate that folder with `npm run vendor`).
 *
 *   node serve.mjs          # http://localhost:8080
 *   PORT=3000 node serve.mjs
 */
import { existsSync, statSync, createReadStream } from 'node:fs';
import { join, extname, normalize, resolve, sep } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT || 8080);

if (!existsSync(join(ROOT, 'vendor', 'three', 'three.module.min.js'))) {
  console.warn('[serve] vendor/ is missing — run `npm install && npm run vendor`');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8'
};

createServer((req, res) => {
  let p;
  try {
    p = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  } catch (e) {
    res.writeHead(400).end('bad request');
    return;
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = resolve(join(ROOT, normalize(p).replace(/^(\.\.[/\\])+/, '')));
  const inside = file === ROOT || file.startsWith(ROOT + sep);

  if (!inside || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found: ' + p);
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  createReadStream(file).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[serve] THE ROOM THAT WASN'T THERE → http://localhost:${PORT}`);
  console.log(`[serve] root: ${ROOT}`);
});
