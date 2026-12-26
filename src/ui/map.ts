import { Rng } from '../core/rng';
import { keyName } from '../core/input';
import type { Settings } from '../core/settings';
import { lit } from '../sim/lamps';
import { clamp, dirFromAngles, v3, type V3 } from '../sim/math';
import type { Sim } from '../sim/sim';
import { newHit } from '../sim/world';
import type { BuiltLevel } from '../world/level';
import { SUN_DIR } from '../world/sun';
import { el } from './ui';

type Ctx = CanvasRenderingContext2D;
type P2 = readonly [number, number];
const sheet = (w: number, h: number): Ctx => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: false })!; };
/** Metres to one picture point of the view from above, and picture points to a metre on the children's paper. */
const FINE = 0.5, PAPER = 4;
/** Seconds between two pictures from the terminal. */
const FEED = 5;
const HAND = '"Coming Soon", "Saira Condensed", sans-serif';

/** What he holds in his hands to find his way: first a drawing by the village children, later a captured field terminal. The world goes on behind it. */
export class MapView {
  readonly root = el('div', { cls: 'map', hidden: true });
  private canvas = el('canvas'); private foot = el('p'); private g = this.canvas.getContext('2d')!;
  private level: BuiltLevel | null = null; private paper: Ctx | null = null; private photo: Photo | null = null;
  private feed = { t: 0, men: [] as { x: number; z: number }[], truck: null as { x: number; z: number; yaw: number } | null, seen: false };
  private note = '';

  /** A canvas does not wait for a font, so the paper is drawn again once the handwriting is there. */
  constructor(private s: Settings) { this.root.append(this.canvas, this.foot); void document.fonts?.load(`36px ${HAND}`).then(() => { this.paper = null; }, () => undefined); }
  attach(level: BuiltLevel): void { this.paper = null; this.photo = null; this.level = level.file.mission ? level : null; }

  update(sim: Sim, dt: number, yaw: number): void {
    const L = this.level, m = sim.mission; if (!L || !m) return;
    if (m.terminal) { this.photo ??= new Photo(L); this.photo.work(sim.player.reading ? 4 : 1.5); } // the picture is built a little at a time
    const on = sim.player.reading; this.root.hidden = !on; if (!on) { this.feed.seen = false; return; }
    if (!m.terminal) this.paper ??= drawn(L);
    this.root.classList.toggle('screen-map', m.terminal);
    const size = Math.round(Math.min(innerHeight * 0.84, innerWidth * 0.78)), k = Math.min(1.5, devicePixelRatio || 1), px = Math.round(size * k);
    if (this.canvas.width !== px) { this.canvas.width = this.canvas.height = px; this.canvas.style.width = this.canvas.style.height = `${size}px`; }
    const K = this.s.keys, note = `Move the mouse to look over it. Wheel: closer. ${keyName(K.fire)}: pin.${m.terminal ? ` ${keyName(K.aim)}: heat.` : ''} ${keyName(K.map)}: put away.`; if (note !== this.note) { this.note = note; this.foot.textContent = note; }
    this.feed.t -= dt; if (m.terminal && (this.feed.t <= 0 || !this.feed.seen)) this.refresh(sim);
    this.paint(sim, px, k, yaw);
  }

  /** One picture from above. Whoever is under a roof is not on it. */
  private refresh(sim: Sim): void {
    const f = this.feed, m = sim.mission!; f.t = FEED; f.seen = true; f.men.length = 0;
    for (const g of sim.guards.list) if (!g.hidden && !g.aboard && !this.roofed(g.pos)) f.men.push({ x: g.pos.x, z: g.pos.z });
    const t = m.truck; f.truck = t?.visible && !this.roofed(t.pos) ? { x: t.pos.x, z: t.pos.z, yaw: t.yaw } : null;
  }
  private roofed(p: V3): boolean { return (this.level!.file.covers ?? []).some((c) => p.x > c.min[0] && p.x < c.max[0] && p.z > c.min[2] && p.z < c.max[2] && p.y > c.min[1] && p.y < c.max[1]); }

  private paint(sim: Sim, S: number, k: number, yaw: number): void {
    const g = this.g, m = sim.mission!, v = sim.scout.map, spec = m.spec, [x0, z0, x1, z1] = spec.bounds, q = S / v.span, kids = !m.terminal, heat = !kids && v.heat, X = (x: number): number => S / 2 + (x - v.x) * q, Z = (z: number): number => S / 2 + (z - v.z) * q;
    const ink = kids ? '#a3261b' : heat ? '#ffffff' : '#ffd08a', text = (t: string, x: number, y: number, s: number, c: string, align: CanvasTextAlign = 'center'): void => { g.font = kids ? `${s * k * 1.1}px ${HAND}` : `500 ${s * k}px "Saira Condensed", sans-serif`; g.textAlign = align; if (!kids) { g.lineWidth = 3 * k; g.strokeStyle = 'rgba(6,10,12,.8)'; g.strokeText(t, x, y); } g.fillStyle = c; g.fillText(t, x, y); };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = kids ? '#0c1117' : '#070b0d'; g.fillRect(0, 0, S, S); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (kids) g.drawImage(this.paper!.canvas, X(x0), Z(z0), (x1 - x0) * q, (z1 - z0) * q);
    else { const p = this.photo!; g.drawImage(p.image(heat), X(x0), Z(z0), (x1 - x0) * q, (z1 - z0) * q); if (!p.done) text(`Receiving the picture, ${Math.round(p.part * 100)}%`, S / 2, S * 0.94, 17, '#bcd4c4'); }
    if (!kids) {
      g.strokeStyle = 'rgba(190,220,205,.14)'; g.lineWidth = k; g.beginPath(); for (let x = Math.ceil((v.x - v.span / 2) / 50) * 50; x < v.x + v.span / 2; x += 50) { g.moveTo(X(x), 0); g.lineTo(X(x), S); } for (let z = Math.ceil((v.z - v.span / 2) / 50) * 50; z < v.z + v.span / 2; z += 50) { g.moveTo(0, Z(z)); g.lineTo(S, Z(z)); } g.stroke();
      for (const n of this.level!.file.mission!.names) text(n.t, X(n.p[0]), Z(n.p[1]) - 9 * k, 15, 'rgba(226,236,231,.92)');
      if (!heat) { // electric light on the snow, as it burns now
        g.globalCompositeOperation = 'screen'; for (const l of sim.lights.lamps) { if (l.range < 2 || !lit(l) || this.roofed(l.pos)) continue; const x = X(l.pos.x), z = Z(l.pos.z), R = Math.max(4 * k, l.range * 0.62 * q), c = g.createRadialGradient(x, z, 0, x, z, R); c.addColorStop(0, 'rgba(255,214,150,.62)'); c.addColorStop(0.45, 'rgba(255,196,120,.26)'); c.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = c; g.beginPath(); g.arc(x, z, R, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over';
      }
      if (heat) { // warm things, soft at the edges
        const glow = (x: number, z: number, r: number, a: number): void => { const R = Math.max(3 * k, r * q), c = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), R); c.addColorStop(0, `rgba(255,255,255,${a})`); c.addColorStop(0.35, `rgba(255,214,130,${a * 0.8})`); c.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = c; g.beginPath(); g.arc(X(x), Z(z), R, 0, 7); g.fill(); };
        for (const l of sim.lights.lamps) if (l.on && l.fed && l.fire) glow(l.pos.x, l.pos.z, 3.4, 1);
        if (this.feed.truck) glow(this.feed.truck.x, this.feed.truck.z, 4.6, 0.85); for (const d of spec.devices) if (d.kind === 'generator' && m.generator) glow(d.at.x, d.at.z, 4.2, 0.45);
        for (const p of this.feed.men) glow(p.x, p.z, 1.5, 1);
      } else if (this.feed.truck) { const t = this.feed.truck; g.save(); g.translate(X(t.x), Z(t.z)); g.rotate(-t.yaw); g.fillStyle = '#39423f'; g.fillRect(-1.1 * q, -3.4 * q, 2.2 * q, 6.6 * q); g.restore(); }
    }
    // What he has to do, and the way home
    g.lineWidth = (kids ? 3 : 2) * k; g.strokeStyle = ink; const ring = (p: V3, done: boolean, r: number): void => { g.globalAlpha = done ? 0.35 : 1; g.beginPath(); if (kids) { g.ellipse(X(p.x), Z(p.z), r * 1.15 * k, r * 0.9 * k, 0.3, 0.4, 6.9); } else g.arc(X(p.x), Z(p.z), r * k, 0, 7); g.stroke(); if (done) { g.beginPath(); g.moveTo(X(p.x) - r * k, Z(p.z)); g.lineTo(X(p.x) - r * 0.2 * k, Z(p.z) + r * 0.7 * k); g.lineTo(X(p.x) + r * 1.2 * k, Z(p.z) - r * k); g.stroke(); } g.globalAlpha = 1; };
    for (const o of spec.objectives) { const d = spec.devices.find((x) => x.kind === (o.done === 'copy' ? 'server' : 'radar')); if (d) ring(d.at, m.is(o), 17); } ring(spec.exit.at, false, 14);
    // What he marked with the glass, fading as it grows old, and his own pins
    for (const x of sim.scout.marks) {
      const age = m.clock - x.t, a = clamp(1.05 - age / 420, 0.35, 1), sx = X(x.pos.x), sz = Z(x.pos.z); g.globalAlpha = a; g.fillStyle = kids ? '#1d2f63' : x.kind === 'camera' ? '#7fd0e6' : '#ff8d6b'; g.beginPath();
      if (x.kind === 'camera') g.rect(sx - 4 * k, sz - 4 * k, 8 * k, 8 * k); else { g.moveTo(sx, sz + 6 * k); g.lineTo(sx - 6 * k, sz - 5 * k); g.lineTo(sx + 6 * k, sz - 5 * k); g.closePath(); } g.fill();
      if (v.span < 200) text(age < 20 ? 'now' : age < 90 ? 'a minute ago' : `${Math.round(age / 60)} min ago`, sx, sz + 20 * k, 12, kids ? '#1d2f63' : '#dfe8e3'); g.globalAlpha = 1;
    }
    for (const p of v.pins) { const sx = X(p.x), sz = Z(p.z); g.strokeStyle = kids ? '#26231f' : '#ffffff'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(sx, sz); g.lineTo(sx, sz - 15 * k); g.stroke(); g.fillStyle = kids ? '#d18a1f' : '#f0b56a'; g.beginPath(); g.arc(sx, sz - 17 * k, 5 * k, 0, 7); g.fill(); g.stroke(); }
    // Himself: an arrow the way he looks
    const p = sim.player.pos, dir = v3(); dirFromAngles(dir, yaw, 0); g.save(); g.translate(clamp(X(p.x), 14 * k, S - 14 * k), clamp(Z(p.z), 14 * k, S - 14 * k)); g.rotate(Math.atan2(dir.x, -dir.z)); g.fillStyle = kids ? '#1f6b3a' : '#8fe3a8'; g.strokeStyle = kids ? '#f3ead2' : '#06100a'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(0, -12 * k); g.lineTo(8 * k, 9 * k); g.lineTo(0, 4 * k); g.lineTo(-8 * k, 9 * k); g.closePath(); g.fill(); g.stroke(); g.restore();
    // The spot a pin would go to
    g.strokeStyle = kids ? 'rgba(38,35,31,.75)' : 'rgba(255,255,255,.8)'; g.lineWidth = 1.5 * k; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { g.moveTo(S / 2 + a * 5 * k, S / 2 + b * 5 * k); g.lineTo(S / 2 + a * 12 * k, S / 2 + b * 12 * k); } g.stroke();
    if (!kids) { const at = Math.floor(m.clock), two = (n: number): string => String(n).padStart(2, '0'); text(`${two(Math.floor(at / 3600) % 24)}:${two(Math.floor(at / 60) % 60)}:${two(at % 60)}   next picture ${Math.max(0, this.feed.t).toFixed(0)} s${heat ? '   heat' : ''}`, 14 * k, 26 * k, 15, '#bcd4c4', 'left'); }
  }
}

/** The valley floor seen straight down: a ray for every half metre, so it shows what is really built. */
class Photo {
  done = false; part = 0; private row: number; private readonly w: number; private readonly h: number; private high: Float32Array; private plain: Ctx; private warm: Ctx; private hit = newHit(); private line: ImageData; private line2: ImageData;
  constructor(private level: BuiltLevel) {
    const [x0, z0, x1, z1] = level.file.mission!.bounds; this.w = Math.round((x1 - x0) / FINE); this.h = Math.round((z1 - z0) / FINE); this.high = new Float32Array(this.w * this.h).fill(-99); this.row = this.h; this.plain = sheet(this.w, this.h); this.warm = sheet(this.w, this.h);
    for (const c of [this.plain, this.warm]) { c.fillStyle = '#10171a'; c.fillRect(0, 0, this.w, this.h); } this.line = this.plain.createImageData(this.w, 1); this.line2 = this.plain.createImageData(this.w, 1);
  }
  image(heat: boolean): HTMLCanvasElement { return (heat ? this.warm : this.plain).canvas; }
  /** A few milliseconds of it, row after row. */
  work(ms: number): void {
    if (this.done) return; const end = performance.now() + ms; do this.scan(); while (!this.done && performance.now() < end);
    if (this.done) this.trees();
  }
  private scan(): void {
    // From the side the moon stands on, so that whatever throws a shadow here is already known
    const row = --this.row, { level, w, h, hit, line, line2, high } = this, [x0, z0] = level.file.mission!.bounds, z = z0 + (row + 0.5) * FINE, world = level.sim.world, top = 140, S = SUN_DIR, flat = Math.hypot(S.x, S.z), dx = S.x / flat, dz = S.z / flat, rise = (S.y / flat) * FINE;
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * FINE; let y = 0, tone = 0.2, blue = 1, light = 0.6;
      if (world.cast(x, top, z, 0, -1, 0, 200, hit)) { y = top - hit.dist; const s = hit.surface; tone = s === 'snow' ? 0.62 : s === 'water' ? 0.2 : s === 'fence' ? 0.4 : hit.ny > 0.6 && y > 2 ? 0.56 : s === 'metal' ? 0.3 : 0.36; if (s === 'water') blue = 1.25; light = clamp((hit.nx * S.x + hit.ny * S.y + hit.nz * S.z) / S.y, 0, 1.9); }
      high[row * w + i] = y; for (let k = 2; k < 34 && light > 0; k += k < 12 ? 1 : 2) { const a = Math.round(i + dx * k), b = Math.round(row + dz * k); if (a < 0 || a >= w || b >= h) break; if (high[b * w + a]! > y + rise * k + 0.25) light = 0; }
      const t = clamp(tone * (0.34 + 0.72 * light) + ((i * 7919 + row * 104729) % 17) * 0.0022, 0.03, 1);
      const o = i * 4; line.data[o] = 175 * t; line.data[o + 1] = 205 * t; line.data[o + 2] = 200 * t * blue; line.data[o + 3] = 255; const c = clamp(t * 0.55, 0, 1); line2.data[o] = 60 * c + 10; line2.data[o + 1] = 40 * c + 8; line2.data[o + 2] = 92 * c + 22; line2.data[o + 3] = 255;
    }
    this.plain.putImageData(line, 0, row); this.warm.putImageData(line2, 0, row); this.part = 1 - this.row / h; this.done = this.row <= 0;
  }
  private trees(): void {
    const [x0, z0] = this.level.file.mission!.bounds;
    for (const [c, a, b] of [[this.plain, 'rgba(24,38,34,.9)', 'rgba(70,92,84,.8)'], [this.warm, 'rgba(18,14,34,.9)', 'rgba(36,26,58,.8)']] as const) for (const t of this.level.trees) { const x = (t.x - x0) / FINE, y = (t.z - z0) / FINE, r = (t.kind > 2 ? 4.6 : 3.4) * t.scale; if (x < -9 || y < -9 || x > this.w + 9 || y > this.h + 9) continue; if (c === this.plain) { c.fillStyle = 'rgba(8,14,16,.34)'; c.beginPath(); c.ellipse(x + r * 1.5, y - r, r * 1.9, r * 0.8, -0.588, 0, 7); c.fill(); } c.fillStyle = a; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = b; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.25, r * 0.42, 0, 7); c.fill(); }
  }
}

/** Crayon and pencil on the back of a school page. Everything is there, nothing is quite where it should be. */
function drawn(L: BuiltLevel): Ctx {
  const f = L.file, m = f.mission!, [x0, z0, x1, z1] = m.bounds, W = (x1 - x0) * PAPER, H = (z1 - z0) * PAPER, g = sheet(W, H), r = new Rng(11), wob = (n: number): number => (r.next() - 0.5) * 2 * n;
  const at = (x: number, z: number): P2 => [(x - x0 + Math.sin(z / 37 + 1) * 5 + Math.sin(z / 13) * 1.6) * PAPER, (z - z0 + Math.sin(x / 41 + 2) * 5 + Math.sin(x / 15) * 1.6) * PAPER];
  g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, W, H); for (let i = 0; i < 2600; i++) { g.fillStyle = r.next() < 0.5 ? 'rgba(120,96,58,.05)' : 'rgba(255,250,235,.10)'; const s = 4 + r.next() * 46; g.fillRect(r.next() * W, r.next() * H, s, s * 0.5); }
  g.strokeStyle = 'rgba(92,120,160,.16)'; g.lineWidth = 2; for (let y = 46; y < H; y += 46) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } // squared by the school's ruler
  g.strokeStyle = 'rgba(110,88,52,.24)'; g.lineWidth = 5; for (const t of [0.5]) { g.beginPath(); g.moveTo(W * t, 0); g.lineTo(W * t + 6, H); g.moveTo(0, H * t); g.lineTo(W, H * t - 5); g.stroke(); } // where it was folded
  g.lineCap = g.lineJoin = 'round';
  /** A line by a small hand: it goes over it twice and never the same. */
  const line = (pts: readonly P2[], colour: string, width: number, shake = 3, times = 2): void => { for (let n = 0; n < times; n++) { g.strokeStyle = colour; g.globalAlpha = 0.72; g.lineWidth = width * (0.8 + r.next() * 0.4); g.beginPath(); pts.forEach((p, i) => { if (!i) { g.moveTo(p[0] + wob(shake), p[1] + wob(shake)); return; } const a = pts[i - 1]!, L_ = Math.hypot(p[0] - a[0], p[1] - a[1]), k = Math.max(1, Math.round(L_ / 34)); for (let j = 1; j <= k; j++) g.lineTo(a[0] + ((p[0] - a[0]) * j) / k + wob(shake), a[1] + ((p[1] - a[1]) * j) / k + wob(shake)); }); g.stroke(); } g.globalAlpha = 1; };
  const scribble = (x: number, y: number, w: number, h: number, colour: string): void => { const pts: P2[] = []; for (let i = 0; i <= 12; i++) pts.push([x + (i / 12) * w, y + (i % 2 ? h : 0)]); g.globalAlpha = 0.5; line(pts, colour, 9, 5, 1); };
  const write = (t: string, x: number, y: number, s: number, c = '#2d2a26', turn = wob(0.09)): void => { g.save(); g.translate(x, y); g.rotate(turn); g.font = `${s}px ${HAND}`; g.fillStyle = g.strokeStyle = c; g.lineWidth = 2.2; g.fillText(t, 0, 0); g.strokeText(t, 0, 0); g.restore(); };
  // The stream in blue, the road in brown
  const ice = f.solids.filter((s) => s.m === 'water').sort((a, b) => a.p[0] - b.p[0]).map((s) => at(s.p[0], s.p[2])); if (ice.length > 1) { line(ice, '#3f78b5', 26, 6, 3); line(ice.map(([x, y]) => [x, y - 5]), '#7fb0dd', 8, 5, 2); }
  for (const rut of f.ruts?.slice(0, 1) ?? []) for (const o of [-9, 9]) line(rut.map(([x, z]) => { const p = at(x, z); return [p[0] + o, p[1]] as const; }), '#7a5230', 6, 4);
  // Trees, a few for many
  L.trees.forEach((t, i) => { if (i % 9 || t.x < x0 || t.x > x1 || t.z < z0 || t.z > z1) return; const [x, y] = at(t.x, t.z), s = 15 + r.next() * 9; line([[x, y + s], [x, y + s * 0.4]], '#7a5230', 5, 1, 1); line([[x - s * 0.7, y + s * 0.4], [x, y - s], [x + s * 0.7, y + s * 0.4], [x - s * 0.7, y + s * 0.4]], '#2f7a45', 5, 2, 1); });
  // The wire, with crosses, because it hurts
  for (const s of f.solids) if (s.cut) { const c = Math.cos(((s.r ?? 0) * Math.PI) / 180), n = Math.sin(((s.r ?? 0) * Math.PI) / 180), h = s.d[0]! / 2, a = at(s.p[0] - c * h, s.p[2] + n * h), b = at(s.p[0] + c * h, s.p[2] - n * h); line([a, b], '#3a3733', 3, 2, 1); if (r.next() < 0.4) { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; line([[x - 5, y - 5], [x + 5, y + 5]], '#3a3733', 3, 1, 1); line([[x + 5, y - 5], [x - 5, y + 5]], '#3a3733', 3, 1, 1); } }
  // Houses, drawn from the front as houses should be
  for (const c of f.covers ?? []) {
    const w = c.max[0] - c.min[0], d = c.max[2] - c.min[2]; if (c.sky > 0.55 || c.max[1] < 0.5) continue; const [x, y] = at(c.min[0] + w / 2 + wob(3), c.min[2] + d / 2 + wob(3)), a = Math.max(4, w * 0.5) * PAPER, b = clamp(d * 0.36, 3, 6) * PAPER;
    scribble(x - a, y - b * 0.3, a * 2, b * 1.3, '#c9a36a'); line([[x - a, y - b * 0.3], [x - a, y + b], [x + a, y + b], [x + a, y - b * 0.3]], '#4a4039', 5); line([[x - a - 9, y - b * 0.3], [x, y - b * 1.5], [x + a + 9, y - b * 0.3], [x - a - 9, y - b * 0.3]], '#a8432d', 6); line([[x - 7, y + b], [x - 7, y + b * 0.3], [x + 7, y + b * 0.3], [x + 7, y + b]], '#4a4039', 4, 1, 1);
  }
  for (const s of f.solids) if (s.s === 'dome') { const [x, y] = at(s.p[0], s.p[2]), R = (s.d[0]! / 2) * PAPER * 1.15, pts: P2[] = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2; pts.push([x + Math.sin(a) * R * 0.86, y - Math.cos(a) * R * (Math.cos(a) > 0 ? 1.2 : 0.8)]); } scribble(x - R * 0.6, y - R * 0.6, R * 1.2, R, '#d9c56a'); line(pts, '#4a4039', 6); for (const k of [-1, 1]) line([[x + k * R * 0.3, y - R * 0.2], [x + k * R * 0.3, y - R * 0.12]], '#4a4039', 9, 1, 1); line([[x - R * 0.35, y + R * 0.35], [x, y + R * 0.2], [x + R * 0.35, y + R * 0.35]], '#4a4039', 5, 2, 1); } // it is not happy
  for (const z of f.ziplines) { const [x, y] = at(z.a[0], z.a[2]), top = y - 150; line([[x - 26, y], [x, top], [x + 26, y]], '#4a4039', 5); for (let i = 1; i < 6; i++) { const k = 1 - i / 6.5; line([[x - 26 * k, y - 150 * (1 - k)], [x + 26 * (k - 0.13), y - 150 * (1 - k + 0.13)]], '#4a4039', 3, 1, 1); } line([[x - 7, top], [x + 7, top]], '#c0392b', 12, 2); const e = at(z.b[0], z.b[2]); line([[x, top], e], '#8a8172', 2, 2, 1); }
  for (const w of f.rappels) { const [x, y] = at(w.p[0], w.p[2]); for (let i = -9; i < 10; i++) line([[x + i * 17, y + wob(5)], [x + i * 17 + 5, y + 34 + wob(8)]], '#6d655a', 5, 2, 1); line([[x, y], [x + 4, y + 88]], '#b98a3c', 4, 3); }
  // Soldiers and lookout towers, where they stood when somebody dared to look
  (f.guards ?? []).forEach((s, i) => { if (i % 2) return; const s0 = s.route[0]!.p, [x, y] = at(s0[0] + wob(5), s0[2] + wob(5)); if (s0[1] < -10) return; line([[x, y], [x, y + 17]], '#1f2d1f', 4, 1, 1); line([[x - 8, y + 30], [x, y + 17], [x + 8, y + 30]], '#1f2d1f', 4, 1, 1); line([[x - 11, y + 7], [x + 13, y + 3]], '#1f2d1f', 4, 1, 1); g.strokeStyle = '#1f2d1f'; g.lineWidth = 4; g.beginPath(); g.arc(x, y - 8, 8, 0, 7); g.stroke(); line([[x - 4, y - 5], [x + 4, y - 5]], '#1f2d1f', 2, 1, 1); });
  // The cairn: stones, and a flower
  { const [x, y] = at(m.exit.p[0], m.exit.p[2]); for (const [a, b, s] of [[-15, 12, 13], [6, 14, 15], [-5, -6, 12], [2, -22, 8]] as const) { g.strokeStyle = '#4a4039'; g.lineWidth = 4; g.beginPath(); g.ellipse(x + a, y + b, s, s * 0.75, wob(0.4), 0, 7); g.stroke(); } for (let i = 0; i < 6; i++) { g.fillStyle = '#d0584a'; g.beginPath(); g.arc(x + 32 + Math.sin(i) * 7, y - 4 + Math.cos(i) * 7, 4.5, 0, 7); g.fill(); } line([[x + 32, y + 3], [x + 30, y + 26]], '#2f7a45', 4, 1, 1); }
  // The moon watches from the corner, and has a face
  { const x = W - 150, y = 150, pts: P2[] = []; for (let i = 0; i <= 20; i++) { const a = 0.5 + (i / 20) * 4.4; pts.push([x + Math.cos(a) * 74, y + Math.sin(a) * 74]); } for (let i = 20; i >= 0; i--) { const a = 0.9 + (i / 20) * 3.6; pts.push([x + 26 + Math.cos(a) * 60, y - 6 + Math.sin(a) * 60]); } scribble(x - 66, y - 20, 34, 60, '#e3c24d'); line(pts, '#b98a1e', 6); for (let i = 0; i < 9; i++) { const sx = W - 60 - r.next() * 560, sy = 40 + r.next() * 190; line([[sx - 9, sy], [sx + 9, sy]], '#d2a92c', 4, 2, 1); line([[sx, sy - 9], [sx, sy + 9]], '#d2a92c', 4, 2, 1); } }
  for (const n of m.names) if (n.kids) { const [x, y] = at(n.at?.[0] ?? n.p[0], n.at?.[1] ?? n.p[1]); g.font = `34px ${HAND}`; const w = g.measureText(n.kids).width, X = clamp(x - w * 0.3, 14, W - w - 14); g.strokeStyle = 'rgba(233,223,196,.85)'; g.lineWidth = 10; g.save(); g.translate(X, y); g.rotate(wob(0.05)); g.strokeText(n.kids, 0, 0); g.fillStyle = g.strokeStyle = '#26396f'; g.lineWidth = 2.4; g.fillText(n.kids, 0, 0); g.strokeText(n.kids, 0, 0); g.restore(); }
  write('For teacher. We drew it from the orchard wall.', 40, H - 92, 44, '#2d2a26', -0.012); write('Come back and mark our homework.', 64, H - 36, 40, '#a3261b', -0.01);
  return g;
}
