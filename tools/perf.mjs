// Boot time, frame cost and memory growth on this machine's GPU: npm run perf
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.addInitScript(() => { window.__marks = []; const t = setInterval(() => { const s = document.querySelector('.foot div:last-child')?.textContent; const m = window.__marks; if (s && m.at(-1)?.[0] !== s) m.push([s, Math.round(performance.now())]); if (s?.startsWith('Ready')) clearInterval(t); }, 10); });
await page.goto(server.resolvedUrls.local[0]); await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: 60000 });
console.log('boot', JSON.stringify(await page.evaluate(() => window.__marks)));
await page.evaluate(() => window.__COLD__.play());
for (const quality of ['low', 'medium']) {
  const r = await page.evaluate((q) => {
    const c = window.__COLD__, g = c.game, gl = document.querySelector('canvas').getContext('webgl2'), px = new Uint8Array(4);
    g.settings.quality = q; g.view.applySettings(); c.step(1); g.input.release(); g.level.sim.respawn(); c.teleport(0.6, 0.08, -1.5); c.act('slot3', true); c.step(1); c.act('slot3', false); const t0 = performance.now(); c.step(1); const cut = +(performance.now() - t0).toFixed(1); c.step(100);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // drain the frames queued above, or the first sample pays for all of them
    const run = (n, each) => { const a = [], b = []; for (let i = 0; i < n; i++) { each?.(i); const t = performance.now(); c.step(1); const m = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); b.push(m - t); } const s = (x, p) => +x.slice().sort((u, v) => u - v)[Math.floor(x.length * p)].toFixed(1); return { frame50: s(a, 0.5), frame99: s(a, 0.99), cpu50: s(b, 0.5), cpu99: s(b, 0.99), first: a.slice(0, 3).map((v) => +v.toFixed(1)) }; };
    const idle = run(120); c.act('fire', true); const firing = run(120); c.act('fire', false);
    return { size: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`, idle, firing, cut };
  }, quality);
  console.log(quality, r.size, `first frame after the switch ${r.cut} ms`, '\n  idle  ', JSON.stringify(r.idle), '\n  firing', JSON.stringify(r.firing));
}
const mem = await page.evaluate(async () => {
  const c = window.__COLD__, out = [], heap = () => { window.gc?.(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(1); };
  c.game.view.render = () => undefined; // simulation, effects and events only, so many minutes fit in seconds
  for (let k = 0; k < 5; k++) { for (let i = 0; i < 40; i++) { const s = (i % 4) + 1; c.act(`slot${s}`, true); c.step(1); c.act(`slot${s}`, false); c.step(90); c.act('fire', true); c.step(40); c.act('fire', false); c.game.level.sim.arms.resupply(); c.act('reload', true); c.step(1); c.act('reload', false); c.step(120); } out.push(heap()); }
  return { minutes: +(c.read().tick / 3600).toFixed(1), heapMB: out, geometries: c.read().geometries, textures: c.read().textures };
});
console.log('memory', JSON.stringify(mem));
await browser.close(); await server.close();
