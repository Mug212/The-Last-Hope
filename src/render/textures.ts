import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
};
/** Visual-only randomness. The simulation has its own seeded generator. */
const rnd = (a = 1, b = 0): number => b + Math.random() * (a - b);

/** One metre grid with half-metre ticks and light grain: scale you can read at a glance. */
export function gridTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.05)})`; g.fillRect(rnd(256), rnd(256), rnd(3, 1), rnd(3, 1)); }
  g.strokeStyle = 'rgba(0,0,0,.09)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, 128, 128); g.strokeRect(128.5, 128.5, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,.30)'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function snowTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#f0f2f4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = rnd(256), y = rnd(256), r = rnd(38, 8);
    for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]] as const) {
      const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      f.addColorStop(0, i % 2 ? 'rgba(150,165,185,.10)' : 'rgba(255,255,255,.16)'); f.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = f; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(90,105,130,${rnd(0.12)})`; g.fillRect(rnd(256), rnd(256), 1, 1); }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(0.24, 0.24); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Diamond wire mesh with alpha. */
export function fenceTexture(): CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.strokeStyle = '#c8cdd2'; g.lineWidth = 3;
  for (let i = -128; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export type DecalKind = 'hard' | 'wood' | 'metal' | 'soft' | 'glass';
export function decalTexture(kind: DecalKind): CanvasTexture {
  const [c, g] = canvas(64, 64);
  const blob = (r: number, col: string, soft = 0.6): void => {
    const f = g.createRadialGradient(32, 32, r * (1 - soft), 32, 32, r);
    f.addColorStop(0, col); f.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = f; g.beginPath(); g.arc(32, 32, r, 0, 7); g.fill();
  };
  const cracks = (n: number, r: number, style: string): void => {
    g.strokeStyle = style; g.lineWidth = 1;
    for (let i = 0; i < n; i++) { const a = rnd(6.28); g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * r * rnd(1, 0.5), 32 + Math.sin(a) * r * rnd(1, 0.5)); g.stroke(); }
  };
  if (kind === 'hard') { blob(28, 'rgba(205,205,200,.75)'); blob(13, 'rgba(60,60,60,.9)'); blob(7, 'rgba(12,12,12,1)', 0.3); cracks(7, 28, 'rgba(50,50,50,.6)'); }
  if (kind === 'wood') { blob(15, 'rgba(225,190,140,.9)'); blob(8, 'rgba(20,12,6,1)', 0.3); g.strokeStyle = 'rgba(235,205,160,.9)'; for (let i = 0; i < 9; i++) { const y = 32 + rnd(8, -8); g.beginPath(); g.moveTo(32 + rnd(-10, -24), y); g.lineTo(32 + rnd(24, 10), y + rnd(2, -2)); g.stroke(); } }
  if (kind === 'metal') { blob(20, 'rgba(190,195,200,.8)', 0.5); blob(12, 'rgba(90,92,96,.95)'); blob(6, 'rgba(8,8,8,1)', 0.2); }
  if (kind === 'soft') { blob(29, 'rgba(70,75,85,.55)', 0.9); blob(12, 'rgba(35,34,36,.85)', 0.8); }
  if (kind === 'glass') { blob(10, 'rgba(255,255,255,.8)'); blob(4, 'rgba(0,0,0,.9)', 0.2); cracks(14, 31, 'rgba(255,255,255,.7)'); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

export function flashTexture(): CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.translate(64, 64); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    g.save(); g.rotate((i / 9) * 6.283 + rnd(0.3)); const l = rnd(60, 30);
    const f = g.createLinearGradient(0, 0, l, 0); f.addColorStop(0, 'rgba(255,225,170,.95)'); f.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(0, -9); g.lineTo(l, 0); g.lineTo(0, 9); g.fill(); g.restore();
  }
  const f = g.createRadialGradient(0, 0, 0, 0, 0, 34); f.addColorStop(0, 'rgba(255,255,240,1)'); f.addColorStop(0.4, 'rgba(255,200,110,.7)'); f.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = f; g.fillRect(-64, -64, 128, 128);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

/** All signs in one texture. Returns the UV rectangle and aspect of each. */
export function signAtlas(texts: string[]): { texture: CanvasTexture; rect: (i: number) => { u: number; v: number; w: number; h: number; aspect: number } } {
  const cols = 3, rows = Math.max(1, Math.ceil(texts.length / cols)), W = 680, H = 96, widths: number[] = [];
  const [c, g] = canvas(W * cols, H * rows);
  texts.forEach((t, i) => {
    const x = (i % cols) * W, y = Math.floor(i / cols) * H;
    g.fillStyle = '#23272b'; g.fillRect(x, y, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 74px "Saira Condensed", sans-serif';
    const w = Math.min(W, Math.ceil(g.measureText(t).width) + 44); widths.push(w); // the sign is cut to its text
    g.strokeStyle = '#d8d2c0'; g.lineWidth = 4; g.strokeRect(x + 4, y + 4, w - 8, H - 8);
    g.fillStyle = '#efe9d6'; g.fillText(t, x + w / 2, y + H / 2 + 4, W - 30);
  });
  const texture = new CanvasTexture(c); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  return { texture, rect: (i) => ({ u: (i % cols) / cols, v: 1 - (Math.floor(i / cols) + 1) / rows, w: widths[i]! / (W * cols), h: 1 / rows, aspect: widths[i]! / H }) };
}
export { canvas as makeCanvas };
