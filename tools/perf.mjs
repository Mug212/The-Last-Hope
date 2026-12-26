// Boot time, frame cost, guard cost and memory growth: npm run perf [-- low|medium|high [cold_open|outpost|yard]].
// Low is measured on the built-in graphics chip, the others on the separate card, when the machine has both. Full HD.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5197, strictPort: false }, logLevel: 'error' }); await server.listen(); let browser;
const end = async (code) => { await Promise.race([browser?.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(code); };
setTimeout(() => { console.log('Out of time'); void end(1); }, 240000).unref(); for (const k of ['unhandledRejection', 'uncaughtException']) process.on(k, (e) => { console.log(String(e).slice(0, 600)); void end(1); });
const views = { gate: [[1.5, 1.65, 34], [0, 1.3, 0], 60], yard: [[-12, 1.65, 9], [6, 1.1, 0], 65], bunkhouse: [[-11.3, 1.62, -12.4], [-13.4, 0.8, -15.6], 60], hut_corner: [[9, 1.7, -5.6], [13.5, 1.5, -10], 58], tower: [[23.0, 6.25, 6.6], [0, 1, 0], 70], range_room: [[55, 1.7, -5.5], [60, 1.4, -7.5], 60], range_courtyard: [[50, 1.7, 29], [50, 1.6, 40], 60],
  cold_ridge: [[-158, 31.6, -117], [0, 4, -40], 65], cold_above: [[-96, 46, 96], [6, 4, -50], 50], cold_yard: [[-30, 1.65, 30], [10, 3, -40], 65], cold_gate: [[6, 2.2, 74], [0, 1.6, 48], 55], cold_corridor: [[30.6, 11.6, -94], [8, 11, -94], 65], cold_home: [[200, 31, 150], [40, 0, 170], 50] };
const placeOf = (n) => (n.startsWith('range_') ? 'yard' : n.startsWith('cold_') ? 'cold_open' : 'outpost');
/** Runs in the page: draws n frames one by one and waits for the graphics chip each time. */
const tools = () => {
  const c = window.__COLD__, gl = document.querySelector('canvas').getContext('webgl2'), px = new Uint8Array(4), drain = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  window.run_ = (n, each) => { drain(); const a = [], b = []; for (let i = 0; i < n; i++) { each?.(i); const t = performance.now(); c.step(1); b.push(performance.now() - t); drain(); a.push(performance.now() - t); } const s = (x, p) => +x.slice().sort((u, v) => u - v)[Math.floor(x.length * p)].toFixed(1), r = c.read(); return { frame50: s(a, 0.5), frame99: s(a, 0.99), cpu50: s(b, 0.5), cpu99: s(b, 0.99), calls: r.calls, kTris: Math.round(r.triangles / 1000) }; };
  const e = gl.getExtension('WEBGL_debug_renderer_info'); return `${e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown chip'} at ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`;
};
for (const quality of process.argv[2] ? [process.argv[2]] : ['low', 'medium']) {
  browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(quality === 'low' ? [] : ['--force_high_performance_gpu']), '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  let page;
  for (const place of process.argv[3] ? [process.argv[3]] : ['cold_open', 'outpost', 'yard']) {
    await page?.close(); page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); // a fresh page, because Low also loads smaller pictures
    await page.addInitScript((q) => { localStorage.setItem('cold-perimeter/settings', JSON.stringify({ v: 2, s: { quality: q } })); window.__marks = []; const t = setInterval(() => { const s = document.querySelector('.foot div:last-child')?.textContent; const m = window.__marks; if (s && m.at(-1)?.[0] !== s) m.push([s, Math.round(performance.now())]); if (s?.startsWith('Ready')) clearInterval(t); }, 10); }, quality);
    await page.goto(`${server.resolvedUrls.local[0]}?seed=1&place=${place}`); await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: 90000, polling: 250 });
    console.log(`\n${quality}, ${place}: ${await page.evaluate(tools)}\n  boot`, JSON.stringify(await page.evaluate(() => window.__marks.filter((m, i, a) => i === 0 || m[0] !== a[i - 1][0]))));
    await page.evaluate(() => window.__COLD__.play());
    for (const [name, view] of Object.entries(views)) if (placeOf(name) === place) console.log(`  ${name.padEnd(16)}`, JSON.stringify(await page.evaluate((v) => { const c = window.__COLD__; c.film(...v); c.step(20); const r = window.run_(60); c.film(); return r; }, view)));
    if (place === 'cold_open') console.log('  the whole base  ', JSON.stringify(await page.evaluate(() => {
      const c = window.__COLD__, s = c.game.level.sim, G = s.guards, cost = [], step = s.step.bind(s); s.step = (x) => { const t = performance.now(); step(x); cost.push(performance.now() - t); }; const at = (p) => { const x = cost.splice(0).sort((a, b) => a - b); return [x[Math.floor(x.length * 0.5)], x[Math.floor(x.length * 0.99)]].map((v) => +v.toFixed(2)); };
      c.game.input.release(); s.respawn(); const calm = window.run_(150), tickCalm = at(); c.teleport(0, 0.05, 10); c.act('fire', true); c.step(4); c.act('fire', false); for (let i = 0; i < 600; i++) { c.step(1); s.player.health = 100; if (c.state !== 'PLAYING') break; } cost.length = 0; const fight = window.run_(240, () => { s.player.health = 100; });
      return { calm, tickCalm, fight, tickFight: at(), inCombat: G.list.filter((g) => g.state === 'Combat').length };
    })));
    else if (place === 'outpost') console.log('  five men firing ', JSON.stringify(await page.evaluate(() => {
      const c = window.__COLD__, s = c.game.level.sim, G = s.guards, step = G.step.bind(G), cost = []; c.game.input.release(); s.respawn(); G.step = (dt) => { const t = performance.now(); step(dt); cost.push(performance.now() - t); };
      const calm = window.run_(120), k = cost.splice(0); c.teleport(2, 0.02, 15); for (let i = 0; i < 900 && !G.list.some((g) => g.state === 'Combat'); i++) { c.step(1); s.player.health = 100; } cost.length = 0;
      const fight = window.run_(240, () => { s.player.health = 100; }), at = (x, p) => +x.sort((a, b) => a - b)[Math.floor(x.length * p)].toFixed(2); return { ...fight, guardsCalm: [at(k, 0.5), at(k, 0.99)], guardsFighting: [at(cost, 0.5), at(cost, 0.99)], calm: calm.frame50 };
    })));
    else console.log('  volk            ', JSON.stringify(await page.evaluate(() => {
      const c = window.__COLD__, g = c.game; g.input.release(); g.level.sim.respawn(); c.teleport(0.6, 0.08, -1.5); c.act('slot3', true); c.step(1); c.act('slot3', false); const t = performance.now(); c.step(1); const swap = +(performance.now() - t).toFixed(1); c.step(100);
      const idle = window.run_(90); c.act('fire', true); const firing = window.run_(120); c.act('fire', false); return { swap, idle, firing };
    })));
  }
  if (quality !== 'low' && process.argv[3] !== 'outpost') console.log('\nmemory', JSON.stringify(await page.evaluate(() => {
    const c = window.__COLD__, out = [], heap = () => { window.gc?.(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(1); }; c.game.view.render = () => undefined; // simulation, effects and events only, so many minutes fit in seconds
    for (let k = 0; k < 4; k++) { for (let i = 0; i < 30; i++) { const s = (i % 4) + 1; c.act(`slot${s}`, true); c.step(1); c.act(`slot${s}`, false); c.step(90); c.act('fire', true); c.step(40); c.act('fire', false); c.game.level.sim.arms.resupply(); c.act('reload', true); c.step(1); c.act('reload', false); c.step(120); } out.push(heap()); }
    return { minutes: +(c.read().tick / 3600).toFixed(1), heapMB: out, geometries: c.read().geometries, textures: c.read().textures };
  })));
  await browser.close();
}
await end(0);
