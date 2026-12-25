import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
type W = Window & { __COLD__: any };
const watch = (page: Page): string[] => { const p: string[] = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') p.push(m.text()); }); page.on('pageerror', (e) => p.push(String(e))); return p; };
const menu = async (page: Page, url = '/'): Promise<void> => { await page.goto(url); await expect(page.getByRole('button', { name: 'Enter the range' })).toBeEnabled({ timeout: 40000 }); };
const read = (page: Page): Promise<any> => page.evaluate(() => (window as unknown as W).__COLD__.read());
const play = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as W).__COLD__.play());

test('boot, play, shoot every weapon, die, restart, pause, leave', async ({ page }) => {
  const errors = watch(page); await menu(page); await play(page);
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
  const errors = watch(page), outside: string[] = []; page.on('request', (r) => { if (!r.url().startsWith('http://localhost:5175') && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await menu(page, 'http://localhost:5175/'); expect(await page.evaluate(() => '__COLD__' in window)).toBe(false);
  await page.getByRole('button', { name: 'Enter the range' }).click(); await page.waitForTimeout(1500); expect(errors).toEqual([]); expect(outside).toEqual([]);
});
