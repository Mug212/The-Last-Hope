// Downloads the CC0 sources named in tools/assets.json and records their licences. Safe to run again: finished files are kept.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const list = JSON.parse(readFileSync('tools/assets.json', 'utf8')), root = 'assets/source', headers = { 'User-Agent': 'grey-box-asset-fetch/1.0' };
const api = async (path) => { const r = await fetch(`https://api.polyhaven.com/${path}`, { headers }); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); };
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex');
const jobs = [], rows = [], known = readFileSync('assets/LICENSES.md', 'utf8');
for (const [kind, folder] of [['hdris', 'hdri'], ['textures', 'textures'], ['models', 'models']]) {
  await Promise.all(Object.entries(list[kind]).map(async ([id, res]) => {
    const [files, info] = await Promise.all([api(`files/${id}`), api(`info/${id}`)]), dir = join(root, folder, id);
    if (kind === 'hdris') jobs.push([files.hdri[res].hdr, join(dir, `${id}.hdr`)]);
    if (kind === 'textures') for (const [map, name] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm']]) if (files[map]) jobs.push([files[map][res].jpg, join(dir, `${name}.jpg`)]); else console.warn(`${id} has no ${map} map`);
    if (kind === 'models') { const b = files.blend[res].blend; jobs.push([b, join(dir, `${id}.blend`)]); for (const [rel, f] of Object.entries(b.include ?? {})) jobs.push([f, join(dir, rel)]); }
    rows.push(`| \`${id}\` | [polyhaven.com/a/${id}](https://polyhaven.com/a/${id}) | ${Object.keys(info.authors).join(', ')} | CC0 1.0 | ${known.match(new RegExp(`\\| \\\`${id}\\\` \\|.*\\| (\\d{4}-\\d\\d-\\d\\d) \\|`))?.[1] ?? new Date().toISOString().slice(0, 10)} |`);
  }));
}
jobs.sort((a, b) => a[0].size - b[0].size);
const total = jobs.reduce((a, [f]) => a + f.size, 0); let done = 0; console.log(`${jobs.length} files, ${(total / 1e6).toFixed(0)} MB`);
const next = async () => {
  for (let j; (j = jobs.shift());) {
    const [f, path] = j;
    if (!(existsSync(path) && statSync(path).size === f.size)) {
      mkdirSync(dirname(path), { recursive: true });
      for (let attempt = 1; ; attempt++) {
        try {
          const r = await fetch(f.url, { headers }); if (!r.ok) throw new Error(`${r.status}`);
          await pipeline(Readable.fromWeb(r.body), createWriteStream(`${path}.part`));
          if (md5(`${path}.part`) !== f.md5) throw new Error('checksum does not match');
          renameSync(`${path}.part`, path); break;
        } catch (e) { if (attempt === 4) throw new Error(`${f.url}: ${e.message}`); await new Promise((s) => setTimeout(s, 1500 * attempt)); }
      }
    }
    done += f.size; console.log(`${((done / total) * 100).toFixed(0)}% ${path}`);
  }
};
await Promise.all([next(), next(), next(), next()]);
// The human body used for hands: CC0 by section C of its LICENSE.md
const mh = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/';
for (const f of ['LICENSE.md', 'makehuman/data/3dobjs/base.obj', 'makehuman/data/rigs/default.mhskel', 'makehuman/data/rigs/default_weights.mhw',
  ...['young', 'old'].flatMap((a) => [`universal-male-${a}-averagemuscle-averageweight`, `african-male-${a}`, `asian-male-${a}`, `caucasian-male-${a}`]).map((n) => `makehuman/data/targets/macrodetails/${n}.target`)]) {
  const path = join(root, 'makehuman', f.split('/').pop()); if (existsSync(path)) continue;
  const r = await fetch(mh + f, { headers }); if (!r.ok) throw new Error(`${f}: ${r.status}`); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, Buffer.from(await r.arrayBuffer())); console.log(path);
}
const file = 'assets/LICENSES.md', text = readFileSync(file, 'utf8'), [a, b] = ['<!-- polyhaven:start -->', '<!-- polyhaven:end -->'];
const block = `${a}\n| Asset | Source | Author | Licence | Date |\n|---|---|---|---|---|\n${rows.sort().join('\n')}\n${b}`;
writeFileSync(file, text.includes(a) ? text.replace(new RegExp(`${a}[\\s\\S]*${b}`), () => block) : `${text.trimEnd()}\n\n## Scans and materials from Poly Haven\n\nProcessed in Blender by \`tools/blender/\`: reduced, re-baked, recombined.\n\n${block}\n`);
console.log('All present and verified');
