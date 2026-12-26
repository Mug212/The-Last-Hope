import { LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, type Mesh, type MeshStandardMaterial, type Object3D, type WebGLRenderer } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type Picture = ImageBitmap & { close?: () => void };
interface Kept { t: Texture; again: () => Promise<Picture> }

/**
 * Loads pictures in the size this computer can carry. They are unpacked away from the main thread, so the page never stalls on them,
 * and once the graphics chip holds them the copy in ordinary memory is given back. If the chip ever forgets, they are fetched again.
 */
export class Pictures {
  private kept: Kept[] = []; /** Model files fetched again after the driver came back, each once. */ private again = new Map<string, Promise<ImageBitmap[]>>();
  /** `share` of the width and height to keep; small pictures stay whole. */
  constructor(private share: number, private sharp: number) {}

  private async shrink(from: Blob | ImageBitmap, flip: boolean): Promise<Picture> {
    const how: ImageBitmapOptions = { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, whole = from instanceof ImageBitmap ? from : await createImageBitmap(from, how);
    if (this.share >= 1 || whole.width <= 256) return whole;
    const small = await createImageBitmap(whole, { resizeWidth: Math.round(whole.width * this.share), resizeHeight: Math.round(whole.height * this.share), resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); whole.close(); return small;
  }
  async load(url: string, colour: boolean, repeat = true, flip = true): Promise<Texture> {
    const get = async (): Promise<Picture> => { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return this.shrink(await r.blob(), flip); };
    const t = new Texture(await get()); t.colorSpace = colour ? SRGBColorSpace : NoColorSpace; t.flipY = false; t.anisotropy = this.sharp; t.minFilter = LinearMipmapLinearFilter; if (repeat) t.wrapS = t.wrapT = RepeatWrapping; t.needsUpdate = true; this.kept.push({ t, again: get }); return t;
  }
  /** Pictures inside a model file. */
  async model(root: Object3D, url: string, gl: GLTFLoader): Promise<void> {
    const mine = this.inside(root), sources = [...new Set(mine.map((t) => t.source))];
    const whole = (): Promise<ImageBitmap[]> => { let p = this.again.get(url); if (!p) this.again.set(url, p = gl.loadAsync(url).then((g) => [...new Set(this.inside(g.scene).map((t) => t.source))].map((s) => s.data as ImageBitmap))); return p; };
    await Promise.all(sources.map(async (s, i) => {
      s.data = await this.shrink(s.data as ImageBitmap, false); const own = mine.filter((x) => x.source === s); for (const x of own) { x.anisotropy = this.sharp; x.needsUpdate = true; }
      this.kept.push({ t: own[0]!, again: async () => this.shrink((await whole())[i]!, false) });
    }));
  }
  private inside(root: Object3D): Texture[] { const out = new Set<Texture>(); root.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m) for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) out.add(t); }); return [...out]; }

  /** Everything the chip has by now is dropped from ordinary memory. */
  release(r: WebGLRenderer): void {
    const has = r.properties as unknown as { get(x: unknown): Record<string, unknown> };
    for (const k of this.kept) { const p = k.t.source.data as Picture | null; if (p?.width && has.get(k.t.source).__version !== undefined) p.close?.(); }
  }
  /** The graphics driver came back with nothing in it. */
  async restore(): Promise<void> { await Promise.all(this.kept.map(async (k) => { const old = k.t.source.data as Picture | null; if (old?.width) return; k.t.source.data = await k.again(); k.t.source.needsUpdate = true; })); this.again.clear(); }
}
