import { CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, type BufferGeometry, type Material } from 'three';
import type { Bullets } from '../sim/ballistics';
import type { Grenades } from '../sim/grenades';
import type { Sim } from '../sim/sim';
import { lerp } from '../sim/math';
import type { Assets } from './assets';

const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), PUFFS = 12;

/** Soft lumps, so a cloud has a surface and not only an edge. */
function lump(): CanvasTexture {
  const c = document.createElement('canvas'), S = c.width = c.height = 128, g = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, d = Math.sqrt(i / 46) * 40, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 13 + ((i * 37) % 11), k = g.createRadialGradient(x, y, 0, x, y, r), v = 175 + ((i * 53) % 80) - (y - 64) * 0.7;
    k.addColorStop(0, `rgba(${v},${v},${v},.34)`); k.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = k; g.fillRect(0, 0, S, S);
  }
  return new CanvasTexture(c);
}

/** Grenades in the air, knives in the air or stuck in a post, and smoke. Nothing is drawn while there is nothing to see. */
export class ThrownView {
  private nades: Mesh[] = []; private shapes: Assets['grenades'];
  private knives: InstancedMesh | null = null;
  private smoke: Mesh<InstancedBufferGeometry, ShaderMaterial>; private at: InstancedBufferAttribute; private how: InstancedBufferAttribute;
  private m = new Matrix4(); private q = new Quaternion(); private r = new Quaternion(); private p = new Vector3(); private d = new Vector3(); private one = new Vector3(1, 1, 1);

  constructor(scene: Scene, private sim: Sim, a: Assets, dim: number) {
    this.shapes = a.grenades; const any = a.grenades.get('frag')!;
    for (let i = 0; i < sim.grenades.pool.length; i++) { const o = new Mesh(any.geometry, any.material); o.visible = false; o.castShadow = true; scene.add(o); this.nades.push(o); }
    let blade: Mesh | null = null; a.guns.thrown?.traverse((o) => { if (o instanceof Mesh) blade ??= o; });
    if (blade) { // laid straight, point at the origin
      const g = ((blade as Mesh).geometry as BufferGeometry).clone().translate(0, -0.121, 0.055).rotateX(0.306);
      this.knives = new InstancedMesh(g, (blade as Mesh).material as Material, 12); this.knives.instanceMatrix.setUsage(DynamicDrawUsage); this.knives.count = 0; this.knives.visible = false; this.knives.frustumCulled = false; this.knives.castShadow = true; scene.add(this.knives);
    }
    const quad = new PlaneGeometry(1, 1), n = sim.grenades.clouds.length * PUFFS, g = new InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'));
    this.at = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute; this.how = new InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    g.setAttribute('at', this.at); g.setAttribute('how', this.how); g.instanceCount = 0;
    this.smoke = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tMap: { value: lump() }, dim: { value: dim } },
      // at: centre and size. how: turn, thickness. A puff thins out before it touches the eye
      vertexShader: `attribute vec4 at; attribute vec2 how; varying vec2 u; varying float k; void main(){ vec4 mv = viewMatrix * vec4(at.xyz, 1.); float s = sin(how.x), c = cos(how.x); vec2 p = position.xy * at.w; mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c); u = uv; k = how.y * smoothstep(.2, 1.6, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D tMap; uniform float dim; varying vec2 u; varying float k; void main(){ vec4 t = texture2D(tMap, u); float a = min(1., t.a * 1.25) * k; if (a < .01) discard; vec3 c = t.rgb; float low = 1. - .35 * smoothstep(.75, .15, u.y); gl_FragColor = vec4(c * c * .5 * low * dim, a);
#include <colorspace_fragment>
}`,
    })); this.smoke.frustumCulled = false; this.smoke.visible = false; this.smoke.renderOrder = 6; scene.add(this.smoke);
  }

  update(alpha: number, camera: Vector3): void {
    const { pool, clouds } = this.sim.grenades as Grenades;
    pool.forEach((g, i) => {
      const o = this.nades[i]!; o.visible = g.on; if (!g.on) return; const s = this.shapes.get(g.kind)!; o.geometry = s.geometry; o.material = s.material;
      o.position.set(lerp(g.prev.x, g.pos.x, alpha), lerp(g.prev.y, g.pos.y, alpha), lerp(g.prev.z, g.pos.z, alpha)); o.rotation.set(g.rest ? Math.PI / 2 : g.spin * 1.7 + 1, i * 1.3 + g.spin * 0.4, 0);
    });
    if (this.knives) this.steel(this.knives, alpha, this.sim.bullets);
    let n = 0;
    for (let c = 0; c < clouds.length; c++) {
      const s = clouds[c]!; if (s.k <= 0.01) continue;
      for (let i = 0; i < PUFFS; i++) { // golden angle around the ball, turning slowly
        const y = 1 - (2 * (i + 0.5)) / PUFFS, a = i * 2.4 + s.t * 0.05 * (i % 2 ? 1 : -1), w = Math.sqrt(1 - y * y) * s.r * 0.62; this.at.setXYZW(n, s.x + Math.cos(a) * w, s.y + y * s.r * 0.42 + 0.2, s.z + Math.sin(a) * w, s.r * (1.25 + (i % 3) * 0.16)); this.how.setXY(n, a * 1.7 + s.t * 0.06, s.k * 0.72); n++;
      }
    }
    this.smoke.visible = n > 0; this.smoke.geometry.instanceCount = n; if (!n) return;
    this.order(n, camera); this.at.needsUpdate = this.how.needsUpdate = true;
  }
  /** Far puffs first. Forty of them at most, nearly in order already. */
  private order(n: number, c: Vector3): void {
    const a = this.at.array as Float32Array, h = this.how.array as Float32Array, far = (i: number): number => (a[i * 4]! - c.x) ** 2 + (a[i * 4 + 1]! - c.y) ** 2 + (a[i * 4 + 2]! - c.z) ** 2;
    for (let i = 1; i < n; i++) for (let j = i; j > 0 && far(j) > far(j - 1); j--) { for (let k = 0; k < 4; k++) { const t = a[j * 4 + k]!; a[j * 4 + k] = a[j * 4 - 4 + k]!; a[j * 4 - 4 + k] = t; } for (let k = 0; k < 2; k++) { const t = h[j * 2 + k]!; h[j * 2 + k] = h[j * 2 - 2 + k]!; h[j * 2 - 2 + k] = t; } }
  }
  private steel(o: InstancedMesh, alpha: number, bullets: Bullets): void {
    let n = 0;
    for (const b of bullets.pool) if (b.active && b.steel && n < 4) { this.d.set(b.vel.x, b.vel.y, b.vel.z).normalize(); this.q.setFromUnitVectors(UP, this.d); this.r.setFromAxisAngle(X, -(b.time + alpha / 60) * 26); this.p.set(lerp(b.prev.x, b.pos.x, alpha), lerp(b.prev.y, b.pos.y, alpha), lerp(b.prev.z, b.pos.z, alpha)); o.setMatrixAt(n++, this.m.compose(this.p, this.q.multiply(this.r), this.one)); }
    for (const k of this.sim.knives) if (k.on) { this.d.set(k.dir.x, k.hard ? 0 : k.dir.y, k.dir.z).normalize(); this.q.setFromUnitVectors(UP, this.d); this.p.set(k.pos.x + this.d.x * (k.hard ? 0.1 : 0.035), k.pos.y + this.d.y * 0.035, k.pos.z + this.d.z * (k.hard ? 0.1 : 0.035)); o.setMatrixAt(n++, this.m.compose(this.p, this.q, this.one)); }
    o.count = n; o.visible = n > 0; if (n) o.instanceMatrix.needsUpdate = true;
  }
  /** Everything is shown once while the level loads, so the first throw does not stutter. */
  warm(on: boolean): void { for (const o of [...this.nades, this.knives, this.smoke]) if (o) o.visible = on; if (this.knives) this.knives.count = on ? 1 : 0; this.smoke.geometry.instanceCount = on ? 1 : 0; }
}
