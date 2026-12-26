import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
type W = Window & { __COLD__: any };
const watch = (page: Page): string[] => { const p: string[] = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') p.push(m.text()); }); page.on('pageerror', (e) => p.push(String(e))); return p; };
const menu = async (page: Page, url = '/?place=yard&mute', enter = 'Enter the range'): Promise<void> => { await page.goto(url); await expect(page.getByRole('button', { name: enter })).toBeEnabled({ timeout: 40000 }); };
const read = (page: Page): Promise<any> => page.evaluate(() => (window as unknown as W).__COLD__.read());
const play = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as W).__COLD__.play());

test('boot, play, shoot every weapon, die, restart, pause, leave', async ({ page }) => {
  test.setTimeout(120000); // two full starts with all sounds
  const errors = watch(page); await menu(page, '/?place=yard'); await play(page);
  for (const slot of [1, 2, 3, 4]) {
    const r = await page.evaluate((s) => { const c = (window as unknown as W).__COLD__; const n = c.read().shots; c.act(`slot${s}`, true); c.step(1); c.act(`slot${s}`, false); c.step(110); c.act('fire', true); c.step(2); c.act('fire', false); c.step(100); c.act('reload', true); c.step(1); c.act('reload', false); c.step(200); return { ...c.read(), fired: c.read().shots - n }; }, slot);
    expect(r.fired).toBeGreaterThan(0); expect(r.phase).toBe('ready');
  }
  await page.evaluate(() => { const c = (window as unknown as W).__COLD__; c.teleport(90, 40, 20); c.step(180); });
  expect((await read(page)).state).toBe('DEAD');
  await page.evaluate(() => (window as unknown as W).__COLD__.step(130));
  expect(await read(page)).toMatchObject({ state: 'PLAYING', health: 100 });
  await page.evaluate(() => { const c = (window as unknown as W).__COLD__; c.free(); c.game.pauseNow(); });
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click(); await page.getByLabel('Field of view').fill('75'); await page.getByRole('button', { name: 'Back' }).last().click();
  await page.getByRole('button', { name: 'Resume' }).click(); expect((await read(page)).state).toBe('PLAYING');
  await page.evaluate(() => (window as unknown as W).__COLD__.game.pauseNow()); await page.getByRole('button', { name: 'Leave the range' }).click();
  expect((await read(page)).state).toBe('MENU');
  await page.reload(); await menu(page); expect(await page.evaluate(() => (window as unknown as W).__COLD__.game.settings.fov)).toBe(75);
  expect(errors).toEqual([]);
});

test('outpost: guards talk, fight, win, lose, and a surrendered man is left alone', async ({ page }) => {
  const errors = watch(page); await menu(page, '/?seed=3', 'Enter the outpost'); await play(page); const cold = <T>(f: (c: any) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.__COLD__)`) as Promise<T>;
  // Seen in the open: shouts with subtitles, an arc towards the man, hits, and a fresh start after death
  await cold((c) => { c.teleport(2, 0.02, 20); for (let i = 0; i < 300 && c.read().health === 100; i++) c.step(4); }); expect((await read(page)).health).toBeLessThan(100);
  await expect(page.locator('.talk p').first()).toBeAttached(); expect(await cold(() => [...document.querySelectorAll('.arcs path')].some((p) => (p as SVGElement).style.opacity !== '0'))).toBe(true);
  await cold((c) => { for (let i = 0; i < 400 && c.state !== 'DEAD'; i++) c.step(5); }); expect((await read(page)).state).toBe('DEAD'); await cold((c) => c.step(160));
  const again = await read(page); expect(again).toMatchObject({ state: 'PLAYING', health: 100 }); expect(again.guards.every((g: any) => g.state === 'Routine')).toBe(true); expect(await page.locator('.talk p').count()).toBe(0);
  // Harming a man with his hands up ends it, with a sentence that says why
  await cold((c) => { const s = c.game.level.sim, g = c.guard(0); s.guards.surrender(g, 'Test'); c.step(40); s.bullets.fire(s.arms.guns.shepherd.def, { x: g.pos.x, y: 0.75, z: g.pos.z + 3 }, { x: 0, y: 0, z: -1 }); c.step(6); });
  expect((await read(page)).state).toBe('DEAD'); await expect(page.getByText('Yusuf does not harm a man who has given up.')).toBeVisible(); await cold((c) => c.step(340)); expect((await read(page)).state).toBe('PLAYING');
  // All five out: it is quiet. Everything falls, drops and lies without a warning in the console
  await cold((c) => { const G = c.game.level.sim.guards; for (let i = 0; i < 5; i++) { G.kill(c.guard(i), { x: i - 2, y: 0, z: 1 }, 'bullet'); c.step(40); } }); await expect(page.getByText('The outpost is quiet.')).toBeVisible(); expect(errors).toEqual([]);
});

test('real mouse and keys: lock, look, walk, fire, unlock pauses', async ({ page }) => {
  const errors = watch(page); await menu(page); await page.getByRole('button', { name: 'Enter the range' }).click();
  await expect.poll(async () => (await read(page)).state).toBe('PLAYING');
  expect(await page.evaluate(() => !!document.pointerLockElement)).toBe(true);
  await page.waitForTimeout(900); const a = await read(page);
  await page.mouse.move(500, 300); await page.mouse.move(560, 310, { steps: 6 });
  await page.keyboard.down('KeyS'); await page.waitForTimeout(500); await page.keyboard.up('KeyS'); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
  const b = await read(page); expect(b.yaw).not.toBe(a.yaw); expect(b.pos.z).toBeGreaterThan(a.pos.z + 0.4); expect(b.shots).toBe(1);
  await page.evaluate(() => document.exitPointerLock()); await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('keys can be changed, and swap instead of clashing', async ({ page }) => {
  await menu(page); await page.getByRole('button', { name: 'Controls' }).first().click();
  await page.getByRole('button', { name: 'Change key for Reload' }).click(); await page.keyboard.press('KeyF');
  await expect(page.getByRole('button', { name: 'Change key for Reload' })).toHaveText('F'); await expect(page.getByRole('button', { name: 'Change key for Use' })).toHaveText('R');
});

test('storage blocked', async ({ page }) => {
  const errors = watch(page); await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
  await menu(page); await play(page); await page.evaluate(() => (window as unknown as W).__COLD__.step(60)); expect((await read(page)).state).toBe('PLAYING'); expect(errors).toEqual([]);
});
test('audio blocked', async ({ page }) => {
  const errors = watch(page); await page.addInitScript(() => { Object.assign(window, { AudioContext: class { constructor() { throw new Error('blocked'); } }, webkitAudioContext: undefined }); });
  await menu(page); await play(page); await page.evaluate(() => { const c = (window as unknown as W).__COLD__; c.step(80); c.act('fire', true); c.step(3); }); expect((await read(page)).shots).toBe(1); expect(errors).toEqual([]);
});
test('graphics context lost and restored', async ({ page }) => {
  const errors = watch(page); await menu(page); await play(page);
  await page.evaluate(() => { const g = document.querySelector('canvas')!.getContext('webgl2')!; const x = g.getExtension('WEBGL_lose_context')!; x.loseContext(); setTimeout(() => x.restoreContext(), 600); });
  await expect(page.getByRole('heading', { name: 'The graphics driver stopped' })).toBeVisible(); await expect(page.getByText('The graphics are back.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click(); await page.waitForTimeout(700);
  const r = await read(page); expect(r.state).toBe('PLAYING'); expect(r.calls).toBeGreaterThan(20); await page.screenshot({ path: 'shots/after_context_loss.png' });
  expect(errors.filter((e) => !/context (lost|restored)/i.test(e))).toEqual([]);
});
test('no WebGL 2 gives a clear message', async ({ page }) => {
  await page.addInitScript(() => { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return t === 'webgl2' ? null : (f as any).call(this, t, ...a); } as any; });
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'This browser cannot draw the game' })).toBeVisible();
});
test('production build: clean console, no test hook, nothing from other servers', async ({ page }) => {
  const errors = watch(page), outside: string[] = []; page.on('request', (r) => { if (!r.url().startsWith('http://localhost:5185') && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await menu(page, 'http://localhost:5185/', 'Enter the outpost'); expect(await page.evaluate(() => '__COLD__' in window)).toBe(false);
  await page.getByRole('button', { name: 'Go to the range' }).click(); await expect(page.getByRole('button', { name: 'Enter the range' })).toBeEnabled({ timeout: 40000 });
  await page.getByRole('button', { name: 'Go to the outpost' }).click(); await expect(page.getByRole('button', { name: 'Enter the outpost' })).toBeEnabled({ timeout: 40000 });
  await page.getByRole('button', { name: 'Enter the outpost' }).click(); await page.waitForTimeout(1500); expect(errors).toEqual([]); expect(outside).toEqual([]);
});
