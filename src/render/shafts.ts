import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type Scene } from 'three';
import type { BuiltLevel } from '../world/level';
import { SUN } from './shading';

const LONG = 21;
/** Sunlight standing in the mist between the trees. One draw for all of it. They fade when he comes close, and show most when he looks towards the sun. */
export class Shafts {
  private mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  constructor(scene: Scene, level: BuiltLevel, most: number) {
    const at: number[] = [], how: number[] = [], firs = level.sim.level.firs, land = level.terrain; let seed = 4711; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // Gaps in the wood: a spot with several trees around it and none on it
    for (let i = 0; i < 14000 && at.length < most * 4 && firs.length; i++) {
      const f = firs[Math.floor(r() * firs.length)]!, a = r() * 6.283, d = 2.5 + r() * 4, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; let near = 0, on = false;
      for (const o of firs) { const q = Math.hypot(o.x - x, o.z - z); if (q < 1.6) { on = true; break; } if (q < 9) near++; }
      if (on || near < 4) continue; at.push(x, land?.height(x, z) ?? 0, z, 0.9 + r() * 2.6); how.push(r(), 0.55 + 0.45 * r());
    }
    const quad = new PlaneGeometry(1, 1, 1, 1), g = new InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('how', new InstancedBufferAttribute(new Float32Array(how), 2)); g.instanceCount = at.length / 4;
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: { value: 0 }, sun: { value: SUN.clone().normalize() }, k: { value: 1 } },
      vertexShader: `attribute vec4 at; attribute vec2 how; uniform vec3 sun; uniform float t; varying vec2 u; varying float a; varying float s;
        void main(){ vec3 mid = at.xyz + sun * ${(LONG / 2).toFixed(1)}; vec3 toEye = cameraPosition - mid; vec3 side = normalize(cross(sun, toEye)); vec3 p = mid + sun * position.y * ${LONG.toFixed(1)} + side * position.x * at.w;
        float d = length(cameraPosition - p), ahead = max(0., dot(normalize(p - cameraPosition), sun)); u = uv; s = how.x;
        a = how.y * smoothstep(2.5, 9., d) * smoothstep(95., 45., d) * (.22 + 1.5 * ahead * ahead) * (.72 + .28 * sin(t * (.21 + how.x * .2) + how.x * 40.)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (a < .012) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `uniform float k, t; varying vec2 u; varying float a, s; void main(){ float x = abs(u.x - .5) * 2., edge = (1. - x * x); edge *= edge * edge; float lines = .72 + .28 * sin(u.x * 21. + s * 60. + t * .05); float along = smoothstep(0., .4, u.y) * smoothstep(1., .4, u.y); gl_FragColor = vec4(vec3(1., .86, .58) * edge * lines * along * a * k * .21, 1.);
#include <colorspace_fragment>
}`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = at.length > 0; scene.add(this.mesh);
  }
  update(time: number, dim: number): void { const u = this.mesh.material.uniforms; u.t!.value = time; u.k!.value = dim; this.mesh.visible = dim > 0.02 && this.mesh.geometry.instanceCount > 0; }
}
