import { DataTexture, DynamicDrawUsage, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, RGBAFormat, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { Tracks } from '../sim/tracks';
import { dress } from './shading';

const W = 64, H = 128, MANY = 400;
/** Depth of a boot print: sole and heel pressed in, with treads, and a soft rim pushed up around them. */
function depth(u: number, v: number): number {
  const oval = (cx: number, cy: number, a: number, b: number): number => 1 - Math.hypot((u - cx) / a, (v - cy) / b), at = Math.max(oval(0.5 + 0.03 * Math.sin(v * 5), 0.63, 0.3, 0.3), oval(0.48, 0.2, 0.23, 0.15));
  const s = Math.min(1, Math.max(0, at * 7 + 0.4)), rim = Math.exp(-Math.pow(at * 6 + 0.75, 2)) * 0.35; return -s * (0.82 + 0.18 * Math.sign(Math.sin(v * 74))) + rim;
}
function pictures(): { map: DataTexture; normal: DataTexture } {
  const c = new Uint8Array(W * H * 4), n = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H, e = 1.5 / W, d = depth(u, v), gx = (depth(u + e, v) - depth(u - e, v)) * 0.9, gy = (depth(u, v + e / 2) - depth(u, v - e / 2)) * 0.9, l = Math.hypot(gx, gy, 1), i = (y * W + x) * 4, pressed = Math.min(1, Math.max(0, -d));
    c[i] = 232 - 128 * pressed; c[i + 1] = 236 - 120 * pressed; c[i + 2] = 244 - 100 * pressed; c[i + 3] = 255 * Math.min(1, Math.abs(d) * 2.6); n[i] = 127.5 - (gx / l) * 127; n[i + 1] = 127.5 - (gy / l) * 127; n[i + 2] = 127.5 + 127 / l; n[i + 3] = 255;
  }
  const make = (data: Uint8Array): DataTexture => { const t = new DataTexture(data, W, H, RGBAFormat); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  const map = make(c); map.colorSpace = SRGBColorSpace; return { map, normal: make(n) };
}

/** Yusuf's footprints in the snow. Guards can follow them, so the player must be able to see them. */
export class Prints {
  private mesh: InstancedMesh; private seen = 0;
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private one = new Vector3(1, 1, 1); private up = new Vector3(0, 1, 0); private last = new Vector3(1e6, 0, 0);
  constructor(scene: Scene, private tracks: Tracks, private yaw: () => number) {
    const { map, normal } = pictures(), g = new PlaneGeometry(0.18, 0.36).rotateX(-Math.PI / 2);
    this.mesh = new InstancedMesh(g, dress(new MeshStandardMaterial({ map, normalMap: normal, transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { key: 'print' }), MANY);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  update(): void {
    const n = this.tracks.count; if (n === this.seen) return; if (n < this.seen) { this.seen = 0; this.last.x = 1e6; }
    for (let i = Math.max(this.seen, n - MANY); i < n; i++) {
      const t = this.tracks.get(i); if (!t) continue; const dx = t.pos.x - this.last.x, dz = t.pos.z - this.last.z, d = Math.hypot(dx, dz), yaw = d > 0.15 && d < 1.8 ? Math.atan2(-dx, -dz) : this.yaw(), side = i % 2 ? 0.1 : -0.1;
      this.last.set(t.pos.x, t.pos.y, t.pos.z); this.m.compose(this.p.set(t.pos.x + Math.cos(yaw) * side, t.pos.y + 0.012, t.pos.z - Math.sin(yaw) * side), this.q.setFromAxisAngle(this.up, yaw - Math.sign(side) * 0.09), this.one); this.mesh.setMatrixAt(i % MANY, this.m);
    }
    this.seen = n; this.mesh.count = Math.min(n, MANY); this.mesh.instanceMatrix.needsUpdate = true;
  }
}
