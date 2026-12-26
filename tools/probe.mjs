// Boot timing and errors, for when the game does not come up: node tools/probe.mjs [seconds] [place] [quality]. Low runs on the built-in graphics chip. FRESH=1 makes every shader new to the driver, as for a first-time player
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5198, strictPort: false }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.argv[4] === 'low' ? [] : ['--force_high_performance_gpu'])] });
// Always close our own browser, even when something hangs: a forgotten one holds hundreds of megabytes
const end = async (code) => { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(code); };
setTimeout(() => { console.log('Out of time'); void end(1); }, 100000).unref(); process.on('unhandledRejection', (e) => { console.log(String(e).slice(0, 600)); void end(1); }); process.on('uncaughtException', (e) => { console.log(String(e).slice(0, 600)); void end(1); });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), ...a);
await page.addInitScript((q) => { if (q) localStorage.setItem('cold-perimeter/settings', JSON.stringify({ v: 1, s: { quality: q } }));
  const P = WebGL2RenderingContext.prototype; for (const n of Object.getOwnPropertyNames(P)) { let f; try { f = P[n]; } catch { continue; } if (typeof f !== 'function') continue; P[n] = function (...a) { const s = performance.now(), r = f.apply(this, a), d = performance.now() - s; if (d > 400) console.info(`slow gl.${n} ${(d / 1000).toFixed(1)} s ${n === 'linkProgram' || n.includes('Program') ? '' : new Error().stack.split('\n').slice(2, 7).map((x) => x.trim().split(' ')[1]).join(' < ')}`); return r; }; } }, process.argv[4]);
if (process.env.FRESH) await page.addInitScript(() => { const P = WebGL2RenderingContext.prototype, f = P.shaderSource, k = (1 + Math.random() * 1e-3).toFixed(9); P.shaderSource = function (sh, src) { return f.call(this, sh, /void main\(\)\s*\{/.test(src) && src.includes('pc_fragColor') ? src.replace(/void main\(\)\s*\{/, 'void main_(){') + `\nvoid main(){ main_(); pc_fragColor.rgb *= ${k}; }` : src); }; });
const seen = new Set(); page.on('console', (m) => { const s = (m.text().match(/ERROR: .*/g) ?? [m.text().slice(0, 300)]).slice(0, 4).join(' | '); if (!seen.has(s)) { seen.add(s); say(m.type(), s); } }); page.on('pageerror', (e) => say('PAGE ERROR', e.message, e.stack?.split('\n')[1]));
await page.addInitScript(() => { let last = ''; setInterval(() => { const s = document.body?.innerText.split('\n').filter(Boolean).slice(-2).join(' / '); if (s !== last) { last = s; console.log('screen:', s); } }, 200); });
await page.goto(`${server.resolvedUrls.local[0]}?mute&place=${process.argv[3] ?? 'outpost'}`);
const ok = await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: (Number(process.argv[2]) || 45) * 1000 }).then(() => true, () => false);
say(ok ? 'MENU' : 'gave up'); await page.waitForTimeout(1500);
if (process.platform === 'win32') console.log(execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like '*ms-playwright*' } | % { '{0,6} MB private  {1}' -f [int]($_.PrivatePageCount/1MB), $(if ($_.CommandLine -match '--type=(\\S+)') { $Matches[1] } else { 'browser' }) }; 'free memory {0} MB' -f [int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)"]).toString());
console.log(await page.evaluate(() => JSON.stringify({ heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), ...window.__COLD__?.read(), guards: undefined }))); await browser.close(); await server.close();
