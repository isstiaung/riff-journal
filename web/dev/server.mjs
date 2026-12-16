// Dev-only fixture server for the web listener. Never deployed.
//
//   npm run build && node dev/server.mjs        → http://localhost:8790
//
// Serves dist/ and answers /api/* with the datasets in dev/fixtures.mjs, through the same
// endpoints the real Pages Functions expose, so the pages under test are byte-for-byte the
// production ones. A "Demo / Worst case / Empty / One / 1,500" switch is injected at the bottom
// of every page (hide it with ?toggle=0). The choice is kept in the URL (?data=worst) and a cookie.
//
// Datasets live in shared/fixtures.ts. There is also a writable "live" journal for testing the
// Android app against this machine instead of the real bucket (it starts from "demo", lives in memory):
//   adb reverse tcp:8790 tcp:8790
//   EXPO_PUBLIC_API_URL=http://localhost:8790 npx expo run:android      (any password works)
// The app's requests carry no ?data=, so they get "live"; POST /api/upload and /api/riffs write to it.
//
// Options (env): PORT, TIMEZONE (the journal's IANA timezone, default Asia/Kolkata, as on the API),
// DEV_API_DELAY_MS (extra latency on /api/metadata), DEV_LOGGED_OUT=1 (first request sees the
// password gate; any password works).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getDataset, DATASETS, DATASET_LABELS } from '../../shared/fixtures.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');
const cacheDir = path.join(here, '.cache');
const PORT = Number(process.env.PORT || 8790);
const DELAY = Number(process.env.DEV_API_DELAY_MS || 0);

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.m4a': 'audio/mp4', '.json': 'application/json' };

function sampleAudio() {
  const file = path.join(cacheDir, 'sample.m4a');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    // 6 seconds of a soft A major arpeggio-ish tone, mono AAC like the app records.
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=277:duration=6',
      '-filter_complex', 'amix=inputs=2,volume=0.4', '-ac', '1', '-ar', '44100', '-c:a', 'aac', file]);
  }
  return file;
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]));
}

function datasetFor(req, url) {
  const fromQuery = url.searchParams.get('data');
  const ref = req.headers.referer ? new URL(req.headers.referer).searchParams.get('data') : null;
  // The app sends no Referer and no fixture cookie: it gets the writable live journal.
  if (!fromQuery && !ref && !cookies(req).fixture && !req.headers.referer) return 'live';
  return fromQuery || ref || cookies(req).fixture || 'demo';
}

// Writable journal for the phone test, plus uploaded audio, in memory.
const TIMEZONE = process.env.TIMEZONE || 'Asia/Kolkata';
const live = getDataset('demo', new Date(), TIMEZONE);
const uploads = new Map();

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

/** The audio bytes from a multipart/form-data body (field "file"). */
function multipartFile(body, contentType) {
  const boundary = /boundary=(.+)$/.exec(contentType || '')?.[1];
  if (!boundary) return null;
  for (const part of body.toString('latin1').split(`--${boundary}`)) {
    const name = /filename="([^"]+)"/.exec(part)?.[1];
    if (!name) continue;
    const start = part.indexOf('\r\n\r\n') + 4;
    const end = part.lastIndexOf('\r\n');
    return { name, data: Buffer.from(part.slice(start, end), 'latin1') };
  }
  return null;
}

const TOGGLE = `
<div id="dev-data-toggle" role="radiogroup" aria-label="Fixture data (dev only)">
  ${Object.keys(DATASETS).map((k) => `<button type="button" data-k="${k}">${DATASET_LABELS[k]}</button>`).join('')}
</div>
<style>
  #dev-data-toggle { position: fixed; left: 50%; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 9999;
    display: flex; gap: 2px; padding: 3px; background: #d4d4d4; border-radius: 999px; font: 12px/1 system-ui, sans-serif; }
  #dev-data-toggle button { all: unset; padding: 6px 10px; border-radius: 999px; color: #333; cursor: pointer; }
  #dev-data-toggle button[aria-checked="true"] { background: #fff; color: #000; }
</style>
<script>
  (() => {
    const url = new URL(location.href);
    const current = url.searchParams.get('data') || document.cookie.match(/fixture=(\\w+)/)?.[1] || 'demo';
    document.querySelectorAll('#dev-data-toggle button').forEach((b) => {
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(b.dataset.k === current));
      b.onclick = () => { document.cookie = 'fixture=' + b.dataset.k + ';path=/'; url.searchParams.set('data', b.dataset.k); location.href = url; };
    });
    // Keep the choice when following the bottom nav links.
    document.querySelectorAll('nav a').forEach((a) => { const u = new URL(a.href); u.searchParams.set('data', current); a.href = u; });
  })();
</script>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (status, body, type = 'application/json', headers = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const jar = cookies(req);
  const authed = process.env.DEV_LOGGED_OUT !== '1' || jar['riff-auth'] === 'dev';

  if (url.pathname === '/api/auth' && req.method === 'POST') {
    return send(200, '{"ok":true}', 'application/json', { 'Set-Cookie': 'riff-auth=dev; Path=/; HttpOnly' });
  }
  if (url.pathname.startsWith('/api/') && !authed) return send(401, '{"error":"Unauthorized"}');
  if (url.pathname === '/api/metadata') {
    if (DELAY) await new Promise((r) => setTimeout(r, DELAY));
    const name = datasetFor(req, url);
    if (name === 'live') console.log(`metadata (live, ${live.riffs.length} riffs)`);
    return send(200, JSON.stringify(name === 'live' ? live : getDataset(name, new Date(), TIMEZONE)));
  }
  if (url.pathname === '/api/upload' && req.method === 'POST') {
    const file = multipartFile(await readBody(req), req.headers['content-type']);
    if (!file) return send(400, '{"error":"No file"}');
    uploads.set(file.name, file.data);
    console.log(`upload ${file.name} ${file.data.length} bytes`);
    return send(200, JSON.stringify({ ok: true, key: `riffs/${file.name}` }));
  }
  if (url.pathname === '/api/riffs' && req.method === 'POST') {
    const riff = JSON.parse((await readBody(req)).toString() || '{}');
    if (!live.riffs.some((r) => r.id === riff.id)) live.riffs.unshift(riff);
    console.log(`riff ${riff.id} ${riff.durationSeconds}s tags=${(riff.tags || []).join(',')} prompt=${riff.promptId ?? '-'} bpm=${riff.bpm ?? '-'}`);
    return send(200, JSON.stringify(live));
  }
  const riffMatch = /^\/api\/riff\/(.+)$/.exec(url.pathname);
  if (riffMatch && uploads.has(decodeURIComponent(riffMatch[1]))) {
    return send(200, JSON.stringify({ url: `http://${req.headers.host}/dev/upload/${riffMatch[1]}` }));
  }
  const uploadMatch = /^\/dev\/upload\/(.+)$/.exec(url.pathname);
  if (uploadMatch && uploads.has(decodeURIComponent(uploadMatch[1]))) return send(200, uploads.get(decodeURIComponent(uploadMatch[1])), 'audio/mp4');
  if (/^\/api\/(riff|digest)\//.test(url.pathname)) return send(200, JSON.stringify({ url: `http://${req.headers.host}/dev/sample.m4a` }));
  if (url.pathname === '/dev/sample.m4a') return send(200, fs.readFileSync(sampleAudio()), 'audio/mp4');

  // Static files from dist/, with clean URLs like Cloudflare Pages
  let file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!path.extname(file)) file += '.html';
  if (!file.startsWith(dist) || !fs.existsSync(file)) return send(404, 'Not found', 'text/plain');
  let body = fs.readFileSync(file);
  if (file.endsWith('.html') && url.searchParams.get('toggle') !== '0') {
    body = body.toString().replace('</body>', `${TOGGLE}\n</body>`);
  }
  const data = url.searchParams.get('data');
  return send(200, body, TYPES[path.extname(file)] || 'application/octet-stream', data ? { 'Set-Cookie': `fixture=${data}; Path=/` } : {});
});

server.listen(PORT, () => console.log(`Fixture server on http://localhost:${PORT}  (datasets: ${Object.keys(DATASETS).join(', ')})`));
