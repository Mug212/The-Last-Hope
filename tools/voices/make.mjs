// Records every sentence the soldiers can say, in four voices, and packs them for the game.
//   cd tools/voices && npm install        (once; the speech engine is not a dependency of the game)
//   node tools/voices/make.mjs [--only=20] [--voice=am_fenrir]
// Needs ffmpeg, and the model files named in README.md. Finished sentences are kept in cache/, so a second run only makes what is new.
// This voice is for soldiers only. The death scene uses a real recording, never this.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { script } from '../../src/ai/lines.ts';

const root = path.resolve(import.meta.dirname, '../..'), home = path.resolve(process.env.VOICES_HOME ?? import.meta.dirname), cache = path.join(home, 'cache'), out = path.join(root, 'assets/audio/voices');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1], only = Number(arg('only') ?? 1e9), RATE = 24000;
/** `pace` and `pitch` keep the four apart. */
const men = [{ id: 'fenrir', voice: 'am_fenrir', pace: 1.02, pitch: 0.97 }, { id: 'michael', voice: 'am_michael', pace: 1.04, pitch: 0.95 }, { id: 'george', voice: 'bm_george', pace: 1.05, pitch: 1 }, { id: 'puck', voice: 'am_puck', pace: 1, pitch: 0.94 }].filter((m) => !arg('voice') || m.voice === arg('voice'));

const need = createRequire(path.join(home, 'package.json')), load = (name, ext) => import(pathToFileURL(need.resolve(name)).href.replace(/\.cjs$/, ext));
const { env } = await load('@huggingface/transformers', '.mjs'); env.allowRemoteModels = false; env.localModelPath = path.join(home, 'models');
const { KokoroTTS } = await load('kokoro-js', '.js');
const levels = readdirSync(path.join(root, 'missions')).map((m) => JSON.parse(readFileSync(path.join(root, 'missions', m, 'level.json'), 'utf8')));
const all = [...script(levels)].slice(0, only); mkdirSync(cache, { recursive: true }); mkdirSync(out, { recursive: true });

/** Silence off both ends, the same loudness for all, then the throat of a man who talks or of one who shouts. */
function shape(pcm, loud, pitch) {
  const n = pcm.length, w = 240; let a = 0, b = n; const level = (i) => { let s = 0; for (let k = i; k < i + w && k < n; k++) s += pcm[k] * pcm[k]; return Math.sqrt(s / w); };
  while (a < n - w && level(a) < 0.008) a += w; while (b > a + w && level(b - w) < 0.006) b -= w; a = Math.max(0, a - w * 2); b = Math.min(n, b + w * 6);
  const cut = pcm.slice(a, b); let sum = 0, c = 0; for (const v of cut) if (Math.abs(v) > 0.01) { sum += v * v; c++; } const k = 0.12 / Math.sqrt(sum / (c || 1)); for (let i = 0; i < cut.length; i++) cut[i] *= k * Math.min(1, (cut.length - i) / 600);
  const p = pitch * (loud ? 1.07 : 1), filter = [`asetrate=${Math.round(RATE * p)}`, `aresample=${RATE}`, `highpass=f=${loud ? 170 : 90}`, ...(loud ? ['equalizer=f=1900:t=q:w=0.9:g=5', 'equalizer=f=3400:t=q:w=1.2:g=3', 'acompressor=threshold=0.06:ratio=6:attack=2:release=60:makeup=3.4', 'asoftclip=type=tanh'] : ['acompressor=threshold=0.12:ratio=3:attack=6:release=120:makeup=1.6']), 'alimiter=limit=0.92:level=0', 'adelay=12'].join(',');
  return new Promise((ok, bad) => {
    const f = spawn('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', `${RATE}`, '-ac', '1', '-i', '-', '-af', filter, '-c:a', 'libmp3lame', '-b:a', '24k', '-ar', `${RATE}`, '-ac', '1', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-']), got = [];
    f.stdout.on('data', (d) => got.push(d)); f.stderr.on('data', (d) => process.stderr.write(d)); f.on('error', bad); f.on('close', (code) => (code ? bad(new Error(`ffmpeg ${code}`)) : ok(Buffer.concat(got)))); f.stdin.end(Buffer.from(cut.buffer, cut.byteOffset, cut.byteLength));
  });
}

let tts = null; const t0 = Date.now(); let made = 0, seconds = 0; const files = new Map();
for (const m of men) for (const [text, loud] of all) {
  const speed = m.pace * (loud ? 1.12 : 1), file = path.join(cache, `${createHash('sha1').update(JSON.stringify([text, loud, m, 'v1'])).digest('hex').slice(0, 20)}.mp3`); files.set(`${m.id} ${text}`, file); if (existsSync(file)) continue;
  const raw = path.join(cache, `${createHash('sha1').update(JSON.stringify([text, m.voice, speed])).digest('hex').slice(0, 20)}.f32`); let audio;
  if (existsSync(raw)) { const b = readFileSync(raw); audio = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  else { tts ??= await KokoroTTS.from_pretrained('kokoro', { dtype: 'q8', device: 'cpu' }); ({ audio } = await tts.generate(text, { voice: m.voice, speed })); writeFileSync(raw, Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength)); }
  writeFileSync(file, await shape(audio, loud, m.pitch)); made++; seconds += audio.length / RATE;
  if (made % 50 === 0) console.log(`${made} made, ${m.id}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
console.log(`${made} new clips, ${seconds.toFixed(0)} s of speech, took ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (men.length < 4 || only < 1e9) process.exit(0);
const clips = {}; for (const [text] of all) clips[text] = [];
for (const m of men) { let at = 0; const parts = all.map(([text]) => { const b = readFileSync(files.get(`${m.id} ${text}`)); clips[text].push(at, b.length); at += b.length; return b; }); writeFileSync(path.join(out, `${m.id}.bin`), Buffer.concat(parts)); console.log(m.id, `${(at / 1e6).toFixed(2)} MB`); }
writeFileSync(path.join(out, 'index.json'), JSON.stringify({ voices: men.map((m) => m.id), clips }));
