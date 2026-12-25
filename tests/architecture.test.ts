import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);
const code = (f: string): string => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('architecture', () => {
  for (const f of [...files('src/sim'), ...files('src/ai')]) {
    it(`${f} has no Three.js, DOM or unseeded randomness`, () => {
      const s = code(f);
      expect(s).not.toMatch(/from ['"]three/);
      expect(s).not.toMatch(/from ['"]\.\.\/(render|audio|ui|world)\//);
      expect(s).not.toMatch(/\b(document|window|navigator|localStorage)\b/);
      expect(s).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    });
  }
  it('all sources avoid runtime CDNs', () => {
    for (const f of files('src')) expect(code(f), f).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
  it('dependencies are pinned exactly', () => {
    const p = JSON.parse(readFileSync('package.json', 'utf8')) as Record<string, Record<string, string>>;
    for (const v of Object.values({ ...p.dependencies, ...p.devDependencies })) expect(v).toMatch(/^\d+\.\d+\.\d+/);
  });
});
