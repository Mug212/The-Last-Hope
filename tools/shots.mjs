// Repeatable screenshots: npm run shots [-- name name ...]. Opens the dev build, poses the game, saves to shots/.
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const D = Math.PI / 180;
/** name: async ({ page, cold }) => pose. `cold(fn, arg)` runs in the page with the test hook. */
const poses = {
  menu: null,
  line: [{ tp: [0.6, 0.08, 3.6, 0, 0] }, { slot: 1 }, { step: 120 }],
  shepherd_ads: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { on: 'aim' }, { step: 60 }],
  shepherd_fire: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 1 }],
  shepherd_bolt: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 26 }],
  shepherd_load: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 80 }, { tap: 'reload' }, { step: 41 }],
  film_bolt: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 10 }, { film: [8, 6] }],
  film_load: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 80 }, { tap: 'reload' }, { step: 8 }, { film: [8, 10] }],
  film_volk: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 18 }, { film: [8, 14] }],
  film_sable: [{ tp: [1, 0.08, -8, 0, 0] }, { slot: 2 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 12 }, { film: [8, 12] }],
  film_scope: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.13 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { zoom: 6 }, { on: 'sprint' }, { step: 40 }, { on: 'fire' }, { step: 3 }, { film: [8, 5] }],
  volk: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 130 }],
  volk_ads: [{ tp: [-6, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  volk_reload: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 74 }],
  sable: [{ tp: [1, 0.08, -8, 0, -4 * D] }, { slot: 2 }, { step: 130 }],
  sable_ads: [{ tp: [1, 0.08, -8, 0, -6 * D] }, { slot: 2 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  longinus: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 4 }, { step: 130 }],
  scope4: [{ tp: [0, 0.08, -1.5, 0.9 * D, 0.1 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 60 }],
  scope12: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.35 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { zoom: 8 }, { on: 'sprint' }, { step: 60 }],
  scope_trace: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.75 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { on: 'sprint' }, { step: 40 }, { on: 'fire' }, { step: 21 }],
  wall: [{ tp: [-39, 0.08, 3, 0, 0] }, { slot: 1 }, { step: 90 }],
  board: [{ tp: [-6.6, 0.08, 3, 90 * D, -3 * D] }, { slot: 2 }, { step: 90 }],
  yard: [{ tp: [30, 0.08, 24, 0, -4 * D] }, { slot: 2 }, { step: 90 }],
  block: [{ tp: [40, 0.08, 10, -45 * D, 8 * D] }, { slot: 2 }, { step: 90 }],
  roof: [{ tp: [56, 9.05, -3.5, 110 * D, -14 * D] }, { slot: 1 }, { step: 90 }],
  room: [{ tp: [55, 0.1, -5.5, -70 * D, -5 * D] }, { slot: 2 }, { step: 90 }],
  courtyard: [{ tp: [50, 0.05, 29, 180 * D, 0] }, { slot: 3 }, { step: 130 }],
  ladder: [{ tp: [55.8, 0.05, -1, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'forward' }, { step: 130 }],
  zip: [{ tp: [55.4, 9.05, -3.6, 90 * D, 0] }, { step: 5 }, { tap: 'interact' }, { step: 130 }],
  rappel: [{ tp: [60.6, 9.05, -9, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'back' }, { step: 100 }],
};
const want = process.argv.slice(2);
const names = want.length ? want : Object.keys(poses);
mkdirSync('shots', { recursive: true });
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' }); await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(String(e)));
await page.goto(url); await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: 60000 });
if (names.includes('menu')) { await page.waitForTimeout(300); await page.screenshot({ path: 'shots/menu.png' }); }
await page.evaluate(() => window.__COLD__.play());
for (const n of names) {
  if (!poses[n]) continue;
  const info = await page.evaluate((steps) => {
    const c = window.__COLD__; c.step(1); c.game.input.release(); c.game.level.sim.respawn(); c.step(60);
    for (const s of steps) {
      if (s.tp) c.teleport(...s.tp); if (s.slot) c.act(`slot${s.slot}`, true), c.step(1), c.act(`slot${s.slot}`, false);
      if (s.on) c.act(s.on, true); if (s.tap) { c.act(s.tap, true); c.step(1); c.act(s.tap, false); }
      if (s.zoom) for (let i = 0; i < s.zoom; i++) { c.game.input.cmd.zoom = 1; c.step(1); }
      if (s.step) c.step(s.step);
    }
    return c.read();
  }, poses[n]);
  await page.screenshot({ path: `shots/${n}.png` });
  const film = poses[n].find((s) => s.film)?.film; // [frames, ticks between]: a strip to judge an animation
  if (film) for (let i = 1; i < film[0]; i++) { await page.evaluate((k) => window.__COLD__.step(k), film[1]); await page.screenshot({ path: `shots/${n}_${i}.png` }); }
  console.log(n.padEnd(15), `${info.calls} calls`, `${Math.round(info.triangles / 1000)}k tris`, info.weapon, info.phase, `ads ${info.ads.toFixed(2)}`, info.traversal);
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'No console errors or warnings');
console.log(await page.evaluate(() => { const g = document.querySelector('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'renderer unknown'; }));
await browser.close(); await server.close();
