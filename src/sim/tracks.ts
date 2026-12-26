import type { Bus } from '../core/bus';
import { copy, v3, type V3 } from './math';
import type { SimEvents } from './world';

export interface Print { pos: V3; t: number; n: number }

/** Footprints Yusuf leaves in snow. The newest 400 are kept, oldest first to go. Where the soldiers walk themselves, his cannot be told from theirs. */
export class Tracks {
  private ring: Print[] = Array.from({ length: 400 }, () => ({ pos: v3(), t: -1e9, n: -1 }));
  count = 0;
  constructor(bus: Bus<SimEvents>, private now: () => number, private trodden: (x: number, z: number) => boolean = () => false) {
    bus.on('step', (e) => { if (e.surface === 'snow' && !this.trodden(e.pos.x, e.pos.z)) this.add(e.pos); });
  }
  add(p: V3): void { const q = this.ring[this.count % this.ring.length]!; copy(q.pos, p); q.t = this.now(); q.n = this.count++; }
  get(n: number): Print | null { const q = this.ring[((n % this.ring.length) + this.ring.length) % this.ring.length]!; return q.n === n ? q : null; }
  clear(): void { for (const q of this.ring) q.n = -1; this.count = 0; }

  /** Newest print within `reach` of a point, no older than `age` seconds and newer than print `after`. */
  near(p: V3, reach: number, age: number, after = -1): Print | null {
    const now = this.now(), r2 = reach * reach;
    for (let n = this.count - 1; n > after && n >= this.count - this.ring.length; n--) {
      const q = this.get(n); if (!q || now - q.t > age) return null;
      const dx = q.pos.x - p.x, dz = q.pos.z - p.z; if (dx * dx + dz * dz < r2 && Math.abs(q.pos.y - p.y) < 2) return q;
    }
    return null;
  }
}
