// Walkable ground for every mission with guards: npm run nav. Writes missions/<name>/nav.bin.
// Run it after changing a level file. A test fails when the file no longer fits the level.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { buildLevel } = await server.ssrLoadModule('/src/world/level.ts'), { bakeFile, initNav } = await server.ssrLoadModule('/src/world/nav.ts'), { initPhysics } = await server.ssrLoadModule('/src/sim/physics.ts');
await initPhysics(); await initNav();
const only = process.argv.slice(2); // names bake only those missions
for (const name of readdirSync('missions')) {
  if (only.length && !only.includes(name)) continue;
  const path = `missions/${name}/level.json`; if (!existsSync(path)) continue;
  const file = JSON.parse(readFileSync(path, 'utf8')); if (!file.guards) continue;
  let t = performance.now(), out; buildLevel({ ...file, guards: undefined, mission: undefined }, 1, (g) => { console.log(`${name}: geometry in ${((performance.now() - t) / 1000).toFixed(1)} s`); t = performance.now(); out = bakeFile(g, file); console.log(`${name}: baked in ${((performance.now() - t) / 1000).toFixed(1)} s, ${(out.length / 1024).toFixed(0)} kB`); return null; });
  writeFileSync(`missions/${name}/nav.bin`, out);
}
await server.close(); process.exit(0);
