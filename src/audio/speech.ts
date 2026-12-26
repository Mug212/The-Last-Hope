import { sentences } from '../ai/lines';

const packs = import.meta.glob('/assets/audio/voices/*.bin', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const indexUrl = Object.values(import.meta.glob('/assets/audio/voices/index.json', { query: '?url', import: 'default', eager: true }) as Record<string, string>)[0];
interface Index { voices: string[]; /** Offset and length of the sentence in each voice's file. */ clips: Record<string, number[]> }
const KEPT = 48;

/** Recorded sentences of the soldiers. They arrive after the game has started, and until then subtitles do the work alone. */
export class Speech {
  private index: Index | null = null; private data: (ArrayBuffer | null)[] = [];
  private kept = new Map<string, AudioBuffer>();

  async load(): Promise<void> {
    if (!indexUrl || this.index) return;
    try {
      const index = await (await fetch(indexUrl)).json() as Index; this.data = index.voices.map(() => null); this.index = index;
      for (let i = 0; i < index.voices.length; i++) { const url = packs[`/assets/audio/voices/${index.voices[i]}.bin`]; if (url) this.data[i] = await (await fetch(url)).arrayBuffer(); }
    } catch { console.warn('The voices of the soldiers could not be read. Subtitles only.'); }
  }
  /** The same name always has the same voice. */
  voiceOf(name: string): { voice: number; rate: number } {
    let h = 7; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return { voice: h % 4, rate: 0.95 + ((h >>> 5) % 11) * 0.01 };
  }
  async clips(c: BaseAudioContext, voice: number, text: string): Promise<AudioBuffer[]> {
    const ix = this.index; if (!ix) return []; const have = this.data[voice] ? voice : this.data.findIndex((d) => d); const d = this.data[have]; if (!d) return [];
    const out = await Promise.all(sentences(text).map(async (s) => {
      const at = ix.clips[s]; if (!at) return null; const key = `${have} ${s}`, was = this.kept.get(key); if (was) { this.kept.delete(key); this.kept.set(key, was); return was; }
      const o = at[have * 2]!, n = at[have * 2 + 1]!;
      try { const b = await c.decodeAudioData(d.slice(o, o + n)); this.kept.set(key, b); if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!); return b; } catch { return null; }
    }));
    return out.filter((b): b is AudioBuffer => !!b);
  }
}
