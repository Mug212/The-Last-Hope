// Listens to the packed clips with a speech recogniser and lists the ones it did not understand.
//   node tools/voices/check.mjs [voice] [every nth]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../..'), home = path.resolve(process.env.VOICES_HOME ?? import.meta.dirname), dir = path.join(root, 'assets/audio/voices');
const need = createRequire(path.join(home, 'package.json')), { env, pipeline } = await import(pathToFileURL(need.resolve('@huggingface/transformers')).href.replace(/\.cjs$/, '.mjs')); env.allowRemoteModels = false; env.localModelPath = path.join(home, 'models');
const index = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')), which = process.argv[2] ?? index.voices[0], nth = Number(process.argv[3] ?? 1), v = index.voices.indexOf(which), pack = readFileSync(path.join(dir, `${which}.bin`));
const hear = await pipeline('automatic-speech-recognition', 'whisper', { dtype: 'q8', device: 'cpu' });
const plain = (s) => s.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(), far = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
let n = 0, bad = 0; for (const [text, at] of Object.entries(index.clips)) {
  if (n++ % nth) continue; const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'mp3', '-i', '-', '-af', 'adelay=300,apad=pad_dur=0.6', '-f', 'f32le', '-ar', '16000', '-ac', '1', '-'], { input: pack.subarray(at[v * 2], at[v * 2] + at[v * 2 + 1]), maxBuffer: 1e8 }).stdout, pcm = new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + r.length));
  let peak = 0; for (const x of pcm) peak = Math.max(peak, Math.abs(x)); const heard = plain((await hear(pcm)).text), want = plain(text), miss = far(heard, want) / want.length, secs = pcm.length / 16000 - 0.9;
  if (miss > 0.34 || peak < 0.3 || secs > 0.5 + want.length * 0.13) { bad++; console.log(`${text}  ->  ${heard}  (${secs.toFixed(1)} s, peak ${peak.toFixed(2)})`); }
}
console.log(`${which}: ${Math.ceil(n / nth)} heard, ${bad} unclear`);
