// Layout-shift harness for the web listener (dev only).
//
//   npm run build && node dev/layout-shift.mjs <label>      e.g. before / after
//
// For every page and flow, at a phone (390x844, touch) and a desktop (1440x900) width, on DevTools'
// "Slow 4G" with the cache disabled (and 4x CPU throttling on the phone), it records a video and every
// layout shift (with the elements that moved, outlined red in the video), then writes
// out/layout-shift/<label>/report.md. Run the same file unchanged before and after a fix.
//
// Uses the fixture server (dev/server.mjs), started here on its own port.
// Browser: set CHROME_PATH, or the newest Playwright Chromium in ~/Library/Caches/ms-playwright is used.

import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'run';
const outDir = path.join(here, '..', 'out', 'layout-shift', label);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    const p = path.join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chromium found; set CHROME_PATH');
}

const children = new Set();
process.on('exit', () => children.forEach((c) => c.kill()));
function startServer(port, env = {}) {
  const child = spawn(process.execPath, [path.join(here, 'server.mjs')], { env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
  children.add(child);
  child.on('exit', () => children.delete(child));
  return new Promise((resolve) => child.stdout.once('data', () => resolve(child)));
}

// "networkidle" never fires on some pages (e.g. after a 401), so cap the wait instead of failing.
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(3000);
}

const OBSERVER = () => {
  window.__shifts = [];
  window.__phase = 'load';
  const selectorPath = (node) => {
    const parts = [];
    let n = node && node.nodeType === 1 ? node : node?.parentElement;
    for (let i = 0; n && i < 3; i++, n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += `#${n.id}`;
      s += [...n.classList].slice(0, 3).map((c) => `.${c}`).join('');
      if (n.dataset?.testid) s += `[data-testid=${n.dataset.testid}]`;
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const flash = (r) => {
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px',
      outline: '3px solid red', pointerEvents: 'none', zIndex: 2147483647, transition: 'opacity 1s' });
    document.documentElement.appendChild(d);
    setTimeout(() => (d.style.opacity = '0'), 50);
    setTimeout(() => d.remove(), 1100);
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      window.__shifts.push({
        t: Math.round(e.startTime), value: e.value, afterInput: e.hadRecentInput, phase: window.__phase,
        sources: e.sources.map((s) => ({
          node: selectorPath(s.node),
          interactive: !!(s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement)?.closest('a, button, input, select, textarea, [role=button], [role=tab]')),
          from: s.previousRect && { x: s.previousRect.x, y: s.previousRect.y, w: s.previousRect.width, h: s.previousRect.height },
          to: s.currentRect && { x: s.currentRect.x, y: s.currentRect.y, w: s.currentRect.width, h: s.currentRect.height },
        })),
      });
      e.sources.forEach((s) => s.currentRect && flash(s.currentRect));
    }
  }).observe({ type: 'layout-shift', buffered: true });
};

// Chrome's CLS: the largest session window (gaps < 1s, window <= 5s) of shifts without recent input.
function cls(shifts) {
  let best = 0, cur = 0, start = -1, last = -1;
  for (const s of shifts.filter((x) => !x.afterInput && x.phase === 'load')) {
    if (start < 0 || s.t - last >= 1000 || s.t - start > 5000) { cur = 0; start = s.t; }
    cur += s.value; last = s.t; best = Math.max(best, cur);
  }
  return best;
}

const WIDTHS = {
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, cpu: 4 },
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, cpu: 1 },
};

// Each scenario: a page, the dataset, whether logged out, and an optional flow run after load settles.
const SCENARIOS = [
  { name: 'home', path: '/' },
  { name: 'timeline', path: '/timeline' },
  { name: 'digests', path: '/digests' },
  { name: 'home-worst', path: '/?data=worst' },
  { name: 'login', path: '/', loggedOut: true, flow: async (page) => {
    await page.getByPlaceholder('Password').fill('anything');
    await page.getByRole('button', { name: /enter/i }).click();
  } },
  { name: 'timeline-filter-play', path: '/timeline', flow: async (page) => {
    await page.locator('.filter-chip', { hasText: 'scales' }).first().click();
    await page.waitForTimeout(800);
    await page.locator('.filter-chip', { hasText: 'all' }).first().click();
    await page.waitForTimeout(800);
    await page.locator('.riff-play').first().click();
    await page.waitForTimeout(2500);
    await page.locator('.riff-play').first().click();
  } },
  { name: 'home-play', path: '/', flow: async (page) => {
    await page.locator('.riff-play').first().click();
    await page.waitForTimeout(2500);
  } },
];

const browser = await chromium.launch({ executablePath: chromePath() });
const rows = [];
const details = [];
let port = 8801;

const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const sc of SCENARIOS.filter((x) => !only || only.includes(x.name))) {
  for (const [wname, w] of Object.entries(WIDTHS)) {
    const server = await startServer(++port, sc.loggedOut ? { DEV_LOGGED_OUT: '1' } : {});
    const videoDir = path.join(outDir, 'raw', `${sc.name}-${wname}`);
    const context = await browser.newContext({ ...w, recordVideo: { dir: videoDir, size: w.viewport } });
    await context.addInitScript(OBSERVER);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.setDefaultNavigationTimeout(60_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 / 8) * 0.9, uploadThroughput: (750 * 1024 / 8) * 0.9,
    });
    if (w.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: w.cpu });

    const sep = sc.path.includes('?') ? '&' : '?';
    await page.goto(`http://localhost:${port}${sc.path}${sep}toggle=0`, { waitUntil: 'load' });
    await settle(page);
    let flowError = null;
    if (sc.flow) {
      await page.evaluate(() => (window.__phase = 'flow'));
      try {
        await sc.flow(page);
      } catch (err) {
        flowError = String(err.message || err).split('\n')[0];
        console.log(`  flow failed: ${flowError}`);
      }
      await settle(page);
    }
    const shifts = await page.evaluate(() => window.__shifts);
    const video = page.video();
    await context.close();
    server.kill();
    const target = path.join(outDir, `${sc.name}-${wname}.webm`);
    fs.renameSync(await video.path(), target);
    fs.rmSync(videoDir, { recursive: true, force: true });

    const loadShifts = shifts.filter((s) => s.phase === 'load');
    const flowShifts = shifts.filter((s) => s.phase === 'flow');
    rows.push({
      page: sc.name, width: wname, cls: cls(shifts).toFixed(4), load: loadShifts.length, flow: flowShifts.length,
      interactive: shifts.filter((s) => s.sources.some((x) => x.interactive)).length,
      afterInput: shifts.filter((s) => s.afterInput).length,
      flowError,
    });
    details.push({ key: `${sc.name} · ${wname}`, shifts });
    console.log(`${sc.name.padEnd(22)} ${wname.padEnd(8)} CLS ${cls(shifts).toFixed(4)}  shifts ${shifts.length}`);
  }
}
await browser.close();

const rect = (r) => (r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}×${Math.round(r.h)}` : '—');
let md = `# Layout shift report: ${label}\n\nSlow 4G, cache disabled, 4× CPU on mobile. CLS = largest session window of load shifts without recent input.\n\n`;
md += '| Page | Width | CLS (load) | Load shifts | Flow shifts | Moved an interactive element | After input |\n| --- | --- | --- | --- | --- | --- | --- |\n';
for (const r of rows) md += `| ${r.page} | ${r.width} | ${r.cls} | ${r.load} | ${r.flow}${r.flowError ? ' (flow failed)' : ''} | ${r.interactive} | ${r.afterInput} |\n`;
md += '\n## Every shift\n';
for (const d of details) {
  if (!d.shifts.length) continue;
  md += `\n### ${d.key}\n`;
  for (const s of d.shifts) {
    md += `- ${s.t}ms · ${s.phase} · score ${s.value.toFixed(4)}${s.afterInput ? ' · after input' : ''}\n`;
    for (const src of s.sources) md += `  - \`${src.node}\`${src.interactive ? ' (interactive)' : ''}: ${rect(src.from)} → ${rect(src.to)}\n`;
  }
}
fs.writeFileSync(path.join(outDir, 'report.md'), md);
console.log(`\nReport: ${path.join(outDir, 'report.md')}`);
