import { BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Sphere, Vector3, type Scene } from 'three';
import type { Level } from '../core/quality';
import type { LandMap } from './landMap';
import { dress } from './shading';

/** Metres between tufts, tufts along one square, squares along the field, blades in a tuft, and corners along a blade. */
const FIELD: Record<Level, { gap: number; n: number; squares: number; blades: number; joints: number; wide: number }> = {
  low: { gap: 0.52, n: 12, squares: 6, blades: 5, joints: 1, wide: 0.026 }, medium: { gap: 0.4, n: 18, squares: 8, blades: 8, joints: 2, wide: 0.013 }, high: { gap: 0.36, n: 24, squares: 10, blades: 9, joints: 3, wide: 0.011 },
};

/** Real blades of grass around the camera. The field is a grid that wraps as he walks: where a tuft stands and how it looks follows from its place alone, so nothing is stored and nothing moves. */
export class Meadow {
  private squares: Mesh[] = []; private side: number; private count: number;
  private uniforms = { tLand: { value: null as unknown }, landBox: { value: null as unknown }, reach: { value: 20 }, gust: { value: new Vector3() }, tick: { value: 0 } };
  constructor(scene: Scene, private land: LandMap, grade: Level) {
    const F = FIELD[grade], J = F.joints, side = this.side = F.gap * F.n, blades = F.blades; this.count = F.squares; this.uniforms.tLand.value = land.map; this.uniforms.landBox.value = land.box; this.uniforms.reach.value = (side * (F.squares - 1)) / 2;
    let seed = 31; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // One tuft: each blade is a strip that narrows to a point
    const pos: number[] = [], blade: number[] = [], idx: number[] = []; for (let b = 0; b < blades; b++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * F.gap * 0.75, look = r() * 6.283, tall = 0.55 + r() * 0.45, from = pos.length / 3, put = (x: number, t: number): void => { pos.push(x * F.wide, t, r() < 0 ? 0 : b); blade.push(Math.cos(a) * d, Math.sin(a) * d, look, tall); };
      for (let j = 0; j < J; j++) { const t = j / J, w = 1 - t * t * 0.7; put(-w / 2, t); put(w / 2, t); } put(0, 1);
      for (let j = 0; j < J - 1; j++) { const k = from + j * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } const e = from + (J - 1) * 2; idx.push(e, e + 1, e + 2);
    }
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('blade', new BufferAttribute(new Float32Array(blade), 4)); g.setIndex(idx);
    const cell = new Float32Array(F.n * F.n * 2); for (let i = 0; i < F.n * F.n; i++) { cell[i * 2] = i % F.n; cell[i * 2 + 1] = Math.floor(i / F.n); } g.setAttribute('cell', new InstancedBufferAttribute(cell, 2)); g.instanceCount = F.n * F.n; g.boundingSphere = new Sphere(new Vector3(side / 2, 0, side / 2), side * 0.71 + 2.5);
    const m = dress(new MeshStandardMaterial({ roughness: 0.8, side: DoubleSide }), {
      key: 'meadow', matt: true, uniforms: this.uniforms,
      vhead: `attribute vec4 blade; attribute vec2 cell; uniform sampler2D tLand, tNoise; uniform vec4 landBox; uniform vec3 eye, gust; uniform float reach, tick; varying vec4 vG;
        vec4 toss(vec2 p){ vec4 q = fract(vec4(p.xyx, p.y) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }`,
      place: `{ vec2 org = modelMatrix[3].xz, id = floor(org / ${F.gap.toFixed(3)} + .5) + cell; vec4 h = toss(id); float c_ = cos(h.z * 6.283), s_ = sin(h.z * 6.283); vec2 root = (id + h.xy) * ${F.gap.toFixed(3)} + mat2(c_, s_, -s_, c_) * blade.xy;
        vec4 l = texture2D(tLand, (root - landBox.xy) * landBox.zw), n1 = texture2D(tNoise, root / 43.), n2 = texture2D(tNoise, root / 9.); float d = distance(root, eye.xz), near = smoothstep(reach, reach * .62, d), k = blade.w * (.65 + .7 * fract(h.w * 9.7 + position.z * .37));
        float tall = (.09 + .42 * smoothstep(.42, .78, n1.r * .6 + n2.g * .45)) * (.55 + .6 * l.b), up_ = tall * k * smoothstep(.06, .55, l.g + (n2.a - .5) * .3) * near;
        float t = position.y, turn = blade.z + h.z * 6.283, wide_ = position.x * (.8 + tall) * (1. + d * .045); vec2 across = vec2(cos(turn), sin(turn)), lean = vec2(-across.y, across.x) * (.25 + .5 * fract(k * 13.7)); float w_ = sin(tick * 1.7 - dot(root, gust.xz) * .55 + h.x * 2.) * .5 + sin(tick * 3.9 + h.y * 6.283 + k * 9.) * .18 + .45; lean += gust.xz * w_ * .11;
        transformed = up_ < .025 ? vec3(0., -999., 0.) : vec3(root.x + across.x * wide_ + lean.x * t * t * up_, l.r - .02 + t * up_ * (1. - .22 * dot(lean, lean) * t), root.y + across.y * wide_ + lean.y * t * t * up_) - modelMatrix[3].xyz;
        vG = vec4(t, fract(h.w * 5.3 + k * 3.1), l.a, step(.982, fract(h.x * 91.7)) * step(blade.w, .8) * step(.3, tall) * (.2 + h.y)); }`,
      head: 'varying vec4 vG;',
      colour: `{ vec4 z = texture2D(tNoise, vW.xz / 67.); vec3 low = mix(vec3(.020, .038, .008), vec3(.030, .036, .010), vG.y), top = mix(vec3(.095, .175, .028), vec3(.215, .250, .062), clamp(vG.y * .75 + z.b * .8 - .35, 0., 1.)); top = mix(top, vec3(.055, .115, .028), vG.z * .8);
        diffuseColor.rgb = mix(low, top, smoothstep(.0, .85, vG.x)); if (vG.w > .0 && vG.x > .8) diffuseColor.rgb = vG.w > .8 ? vec3(.75, .72, .66) : vG.w > .5 ? vec3(.72, .50, .06) : vec3(.33, .20, .55);
        float s = max(dot(normalize(vW - cameraPosition), sunDir), 0.); diffuseColor.rgb *= 1. + 1.1 * s * s * s * vG.x; }`,
      normal: 'normal = normalize((viewMatrix * vec4(normalize(vec3(0., 1., 0.) + sunDir * .25), 0.)).xyz);',
    });
    for (let i = 0; i < F.squares * F.squares; i++) { const q = new Mesh(g as BufferGeometry, m); q.receiveShadow = true; q.renderOrder = 1; scene.add(q); this.squares.push(q); }
  }
  show(on: boolean): void { for (const m of this.squares) m.visible = on; }
  update(eye: Vector3, time: number, wind: { x: number; z: number }): void {
    const S = this.side, n = this.count; this.uniforms.tick.value = time; this.uniforms.gust.value.set(wind.x, 0, wind.z).multiplyScalar(1 / Math.max(1, Math.hypot(wind.x, wind.z) / 2.2));
    const ci = Math.round(eye.x / S - n / 2), cj = Math.round(eye.z / S - n / 2);
    for (let k = 0; k < this.squares.length; k++) { const i = ci + (((k % n) - ci) % n + n) % n, j = cj + ((Math.floor(k / n) - cj) % n + n) % n, m = this.squares[k]!, x = i * S, z = j * S; if (m.position.x !== x || m.position.z !== z || m.position.y === 0) { const y = this.land.at(x + S / 2, z + S / 2, 0); m.position.set(x, y || 0.001, z); m.updateMatrixWorld(); } }
  }
}
