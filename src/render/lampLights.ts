import { AdditiveBlending, BoxGeometry, CircleGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, ShaderMaterial, Vector3, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../sim/math';
import { lit, type Lamp } from '../sim/lamps';
import type { Effects } from './effects';
import { shared } from './shading';

// Daylight: a fire warms the men beside it and hardly colours the snow
const REAL = 3, warm = 0xffd9a6;

/** Lamps and fires. Only the nearest few light the scene, and each fades out before another takes its place. */
export class LampLights {
  private lights: PointLight[] = [];
  private bulbs: InstancedMesh; private shown: boolean[] = [];
  private flames: { mesh: Mesh; at: Vector3; t: number }[] = [];
  private order: { l: Lamp; d: number }[];
  private bright = new Color(0xffc27a).multiplyScalar(2.4); private dead = new Color(0x060708);
  private fire = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { t: { value: 0 }, tNoise: shared.tNoise! },
    vertexShader: 'varying vec2 u; varying float s; void main(){ u = uv; vec4 o = modelMatrix * vec4(0., 0., 0., 1.); s = fract(o.x * .37 + o.z * .71); vec3 side = normalize(cross(vec3(0., 1., 0.), cameraPosition - o.xyz)); vec4 w = o + vec4(side * position.x + vec3(0., position.y, 0.), 0.); w.xyz += normalize(cameraPosition - o.xyz) * position.z; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D tNoise; uniform float t; varying vec2 u; varying float s; void main(){
      float a = texture2D(tNoise, vec2(u.x * .32 + s, u.y * .30 - t * .62)).b, b = texture2D(tNoise, vec2(u.x * .75 - s, u.y * .55 - t * 1.05)).a, bend = (a - .5) * .55 * u.y;
      float side = 1. - smoothstep(.05, .5 - .30 * u.y, abs(u.x - .5 + bend)), heat = side * (1.25 - u.y * 1.25) * smoothstep(0., .1, u.y) + (b - .52) * .85 * side - .12;
      heat = clamp(heat, 0., 1.); vec3 c = mix(vec3(.55, .07, .01), vec3(1., .42, .07), smoothstep(.08, .45, heat)); c = mix(c, vec3(1., .86, .48), smoothstep(.5, .95, heat)); gl_FragColor = vec4(c * smoothstep(.02, .3, heat) * 1.15, 1.);
#include <colorspace_fragment>
}`,
  });

  /** `inside` says which lamps hang in a closed room: outdoors the sun leaves them little to do. At `night` the lamp map does the lamps, and only fires, which flicker, are lights of their own. */
  constructor(scene: Scene, private lamps: readonly Lamp[], private fx: Effects, private inside: (p: { x: number; y: number; z: number }) => boolean, real = REAL, private night = false) {
    if (night) real = Math.min(real, lamps.filter((l) => l.fire).length);
    for (let i = 0; i < Math.min(real, lamps.length); i++) { const p = new PointLight(warm, 0, 10, 1.7); this.lights.push(p); scene.add(p); }
    const with_ = lamps.map((l, i) => ({ l, i })).filter((x) => !x.l.fire), at = new Matrix4();
    this.bulbs = new InstancedMesh(new BoxGeometry(0.42, 0.03, 0.1), new MeshBasicMaterial(), Math.max(1, lamps.length)); this.bulbs.frustumCulled = false; this.bulbs.count = lamps.length;
    lamps.forEach((_, i) => { this.bulbs.setMatrixAt(i, at.makeScale(0, 0, 0)); this.bulbs.setColorAt(i, this.dead); }); for (const { l, i } of with_) this.bulbs.setMatrixAt(i, at.makeTranslation(l.pos.x, l.pos.y + 0.02, l.pos.z)); if (with_.length) scene.add(this.bulbs);
    const flame = mergeGeometries([new PlaneGeometry(0.5, 0.62).translate(0, 0.26, 0), new PlaneGeometry(0.36, 0.46).translate(0.08, 0.18, 0.1), new PlaneGeometry(0.33, 0.4).translate(-0.1, 0.15, 0.15)]), coals = new CircleGeometry(0.28, 16).rotateX(-Math.PI / 2), glow = new MeshBasicMaterial({ color: 0xff5a14 });
    for (const l of lamps) if (l.fire) {
      const mesh = new Mesh(flame, this.fire); mesh.position.set(l.pos.x, l.pos.y - 0.2, l.pos.z); mesh.frustumCulled = false; scene.add(mesh); const c = new Mesh(coals, glow); c.position.set(l.pos.x, l.pos.y - 0.13, l.pos.z); scene.add(c); this.flames.push({ mesh, at: new Vector3(l.pos.x, l.pos.y + 0.25, l.pos.z), t: 0 });
    }
    this.order = lamps.filter((l) => !night || l.fire).map((l) => ({ l, d: 0 }));
  }

  update(eye: Vector3, time: number, dt: number): void {
    this.fire.uniforms.t!.value = time;
    this.lamps.forEach((l, i) => { const on = lit(l); if (this.shown[i] === on) return; this.shown[i] = on; this.bulbs.setColorAt(i, on ? this.bright : this.dead); this.bulbs.instanceColor!.needsUpdate = true; });
    for (const o of this.order) o.d = lit(o.l) ? Math.hypot(o.l.pos.x - eye.x, o.l.pos.y - eye.y, o.l.pos.z - eye.z) : 1e6;
    this.order.sort((a, b) => a.d - b.d); const next = this.order[this.lights.length]?.d ?? 1e6;
    this.lights.forEach((p, i) => {
      const { l, d } = this.order[i]!; if (d > 1e5) { p.intensity = 0; return; }
      p.position.set(l.pos.x, l.pos.y + (l.fire ? 0.35 : 0), l.pos.z); p.distance = l.fire ? (this.night ? 11 : 5) : l.range; p.color.set(l.fire ? 0xff8b3a : warm);
      const f = l.fire ? 1.15 + 0.22 * Math.sin(time * 11 + 1) * Math.sin(time * 7.3) + 0.16 * Math.sin(time * 23.7) : 1; p.intensity = (l.fire ? (this.night ? 5 : 1.7) : this.inside(l.pos) ? 26 : 4) * f * clamp((next - d) / 3, 0, 1);
    });
    for (const f of this.flames) { if ((f.t -= dt) > 0 || f.at.distanceTo(eye) > 90) continue; f.t = 0.09 + Math.random() * 0.08; this.fx.firesmoke(f.at); }
  }
}
