/**
 * Tiny production server for THE ROOM THAT WASN'T THERE.
 * Builds the game first if `dist/` is missing, then serves it on PORT (8080).
 *   node serve.mjs
 */
import { existsSync, statSync, createReadStream } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';

const DIST = 'dist';
const PORT = Number(process.env.PORT || 8080);

if (!existsSync(join(DIST, 'index.html'))) {
  console.log('[serve] dist/ missing — building…');
  execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg'
};

createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (p === '/' || !extname(p)) p = '/index.html';
  const safe = normalize(p).replace(/^(\.\.[/\\])+/, '');
  const file = join(DIST, safe);
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  createReadStream(file).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[serve] THE ROOM THAT WASN'T THERE → http://0.0.0.0:${PORT}`);
});
