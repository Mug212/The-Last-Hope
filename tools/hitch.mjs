// Names every slow frame in a fight, twice over: a hitch only in the first round is start-up cost, one in both is real. node tools/hitch.mjs
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5196, strictPort: false }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required'] });
const end = async (code) => { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(code); };
setTimeout(() => { console.log('Out of time'); void end(1); }, 110000).unref(); for (const k of ['unhandledRejection', 'uncaughtException']) process.on(k, (e) => { console.log(String(e).slice(0, 600)); void end(1); });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.on('console', (m) => { if (m.type() !== 'debug' && m.type() !== 'log') console.log(m.type(), m.text().slice(0, 200)); });
await page.goto(`${server.resolvedUrls.local[0]}?seed=1&place=outpost`); await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: 70000, polling: 250 }); await page.evaluate(() => window.__COLD__.play());
console.log(JSON.stringify(await page.evaluate(() => {
  const c = window.__COLD__, g = c.game, s = g.level.sim, out = [], parts = {}, seen = []; let programs = g.view.renderer.info.programs.length;
  const wrap = (o, k, name) => { const f = o[k]; o[k] = function (...a) { const t = performance.now(), r = f.apply(this, a); parts[name] = (parts[name] ?? 0) + performance.now() - t; return r; }; };
  wrap(s, 'step', 'sim'); wrap(s.guards, 'step', 'guards'); for (const k of ['sense', 'notice', 'think', 'move', 'fight', 'go', 'say']) wrap(s.guards, k, `g.${k}`); wrap(s.guards.d.nav, 'path', 'path'); wrap(g.view, 'update', 'update'); wrap(g.view, 'render', 'render'); wrap(g.audio, 'play', 'audio'); wrap(g.view.soldiers, 'update', 'soldiers'); wrap(g.view.effects, 'update', 'effects'); wrap(g.view.land, 'update', 'land');
  for (const e of ['shot', 'noise', 'guardShot', 'say', 'hurt']) s.bus.on(e, () => seen.push(e));
  const gl = g.view.renderer.getContext(), px = new Uint8Array(4), all = [];
  for (let round = 0; round < 2; round++) {
    g.input.release(); s.respawn(); c.step(30); c.teleport(2, 0.02, 15);
    for (let i = 0; i < 900; i++) { for (const k in parts) parts[k] = 0; seen.length = 0; const t = performance.now(); c.step(1); const cpu = performance.now() - t; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const d = performance.now() - t; all.push(d); s.player.health = 100;
      const p = g.view.renderer.info.programs.length; if (d > 34) out.push(`r${round} f${i} ${d.toFixed(0)}ms cpu ${cpu.toFixed(0)} ${p > programs ? `+${p - programs} shaders ` : ''}${Object.entries(parts).filter(([, v]) => v > 3).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')} [${seen}]`); programs = p; }
  }
  all.sort((a, b) => a - b); return { frames: all.length, p50: all[900].toFixed(1), p99: all[1782].toFixed(1), slow: out };
}), null, 1));
await end(0);
