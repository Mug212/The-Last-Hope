// Vitest loads two copies of itself when Windows reports a lower-case drive letter (VS Code does this).
// Start it from the same folder with the letter in upper case. A no-op on macOS and Linux.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..').replace(/^[a-z]:/, (d) => d.toUpperCase());
const bin = resolve(root, 'node_modules/vitest/vitest.mjs');
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: { ...process.env, PWD: root } });
process.exit(r.status ?? 1);
