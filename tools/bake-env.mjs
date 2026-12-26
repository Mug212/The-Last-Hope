// Filters the sky light for every roughness once, so players do not wait for it at each start. Run after changing ambient.hdr.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5196 }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(() => { console.log('Out of time'); void browser.close().finally(() => process.exit(1)); }, 90000).unref();
const page = await browser.newPage(); page.on("pageerror", (e) => console.log(String(e))); page.on("console", (m) => { if (!m.text().includes("vite")) console.log(m.text()); });
await page.goto(`${server.resolvedUrls.local[0]}tools/bake-env.html`); await page.waitForFunction(() => window.baked, null, { timeout: 80000 });
const data = Buffer.from(await page.evaluate(() => window.baked), 'base64'); writeFileSync('assets/landscape/environment.bin', data);
const v = new Uint16Array(data.buffer, data.byteOffset, data.length / 2); console.log(`environment.bin ${v[0]} px, ${v[1]} levels, ${(data.length / 1024).toFixed(0)} kB, ${v.slice(2).filter((x) => x > 0).length} values above zero`);
await browser.close(); await server.close(); process.exit(0);
