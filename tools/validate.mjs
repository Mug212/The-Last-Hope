// Checks every mission: npm run validate. Fails when one cannot be walked, guarded or finished.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { checkMission } = await server.ssrLoadModule('/tools/mission-check.ts'), { validateLevel } = await server.ssrLoadModule('/src/world/schema.ts'), { initNav } = await server.ssrLoadModule('/src/world/nav.ts'), { initPhysics } = await server.ssrLoadModule('/src/sim/physics.ts');
await initPhysics(); await initNav(); let failed = false;
for (const name of readdirSync('missions')) {
  const path = `missions/${name}/level.json`; if (!existsSync(path)) continue; const file = JSON.parse(readFileSync(path, 'utf8'));
  const { problems, notes } = file.mission ? checkMission(file, new Uint8Array(readFileSync(`missions/${name}/nav.bin`)), JSON.parse(readFileSync(`missions/${name}/entries.json`, 'utf8'))) : { problems: validateLevel(file), notes: [] };
  console.log(`${name}: ${problems.length ? `${problems.length} problems` : 'fine'}`); for (const n of notes) console.log(`  ${n}`); for (const p of problems) { failed = true; console.log(`  PROBLEM ${p}`); }
}
await server.close(); process.exit(failed ? 1 : 0);
