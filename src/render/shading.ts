import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, RepeatWrapping, RGBAFormat, ShaderChunk, Vector2, Vector3, type IUniform, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Maps } from './assets';
import { SUN_DIR } from '../world/sun';

/** Direction towards the photographed sun. The mountains' baked shadows and the sky use the same one. */
export const SUN = new Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
export const SUN_COLOR = new Color(1, 0.83, 0.64);
export const SUN_POWER = 5.2;
export const SKY_GAIN = 1.0;

/** Tiling smooth noise in four channels, each a different size of blotch. */
function noiseTexture(): DataTexture {
  const n = 256, d = new Uint8Array(n * n * 4); let s = 9; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  [4, 8, 16, 32].forEach((base, ch) => {
    const v = new Float32Array(n * n);
    for (let o = 0, amp = 1; o < 4; o++, amp *= 0.5) {
      const f = base << o, g = Array.from({ length: f * f }, r); if (f > n) break;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = (x / n) * f, w = (y / n) * f, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i1 = (i + 1) % f, j1 = (j + 1) % f;
        v[y * n + x]! += amp * (g[j * f + i]! * (1 - p) * (1 - q) + g[j * f + i1]! * p * (1 - q) + g[j1 * f + i]! * (1 - p) * q + g[j1 * f + i1]! * p * q);
      }
    }
    let lo = 9, hi = -9; for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    for (let i = 0; i < v.length; i++) d[i * 4 + ch] = ((v[i]! - lo) / (hi - lo)) * 255;
  });
  const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const COVERS = 4;
/** Shared by every material in the world, so one change reaches all of them. */
export const shared: Record<string, IUniform> = {
  tFar: { value: null }, mFar: { value: new Matrix4() }, farTexel: { value: new Vector2(1 / 2048, 1 / 1024) }, tNoise: { value: null },
  coverMin: { value: Array.from({ length: COVERS }, () => new Vector3(1e6, 0, 0)) }, coverMax: { value: Array.from({ length: COVERS }, () => new Vector3(1e6, 0, 0)) }, coverSky: { value: new Array(COVERS).fill(1) as number[] }, coverEdge: { value: new Array(COVERS).fill(8) as number[] },
  nearC: { value: new Vector3() }, eye: { value: new Vector3() }, treeD: { value: 40 }, sunDir: { value: SUN }, hazeColor: { value: new Color(0.30, 0.315, 0.36) }, hazeSun: { value: new Color(0.95, 0.66, 0.42) }, hazeK: { value: 0.00030 },
};
/** Weak graphics chips get shorter shaders. Set once, before anything is compiled. */
let lean = false;
export function setupShading(covers: { min: number[]; max: number[]; sky: number }[], low = false): void {
  lean = low;
  shared.tNoise!.value ??= noiseTexture();
  covers.slice(0, COVERS).forEach((c, i) => { (shared.coverMin!.value as Vector3[])[i]!.fromArray(c.min); (shared.coverMax!.value as Vector3[])[i]!.fromArray(c.max); (shared.coverSky!.value as number[])[i] = c.sky; (shared.coverEdge!.value as number[])[i] = c.sky < 0.3 ? 8 : 1.8; /* sharp inside walls, soft under an open roof */ });
}

export const common = (): string => (lean ? '\n#define LEAN\n' : '') + COMMON;
const COMMON = /* glsl */`
  uniform highp sampler2D tFar; uniform sampler2D tNoise; uniform mat4 mFar; uniform vec2 farTexel; uniform vec3 coverMin[${COVERS}], coverMax[${COVERS}]; uniform float coverSky[${COVERS}], coverEdge[${COVERS}];
  uniform vec3 nearC, sunDir, hazeColor, hazeSun; uniform float hazeK;
  float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  /** Sun reaching a point past every tree and building in the valley. Softer with distance from the caster is not needed: the sun is low and hazy. */
  float farSun(vec3 p, float bias){
    vec3 k = p - nearC; float w = smoothstep(31., 37., length(k - sunDir * dot(k, sunDir))); if (w <= 0.) return 1.;
    vec3 q = (mFar * vec4(p, 1.)).xyz; if (q.x < .002 || q.x > .998 || q.y < .002 || q.y > .998) return 1.;
    float a = grain(gl_FragCoord.xy) * 6.283, s = 0.; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    #ifdef LEAN
      s = step(q.z - bias, texture2D(tFar, q.xy + r * vec2(.3, .4) * farTexel).r) + step(q.z - bias, texture2D(tFar, q.xy - r * vec2(.7, .5) * farTexel).r); return mix(1., s * .5, w);
    #endif
    s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(.35, .1) * farTexel).r); s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(-.3, .75) * farTexel).r);
    s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(-.9, -.35) * farTexel).r); s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(.2, -1.15) * farTexel).r);
    s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(1.25, -.5) * farTexel).r); s += step(q.z - bias, texture2D(tFar, q.xy + r * vec2(.95, 1.05) * farTexel).r);
    return mix(1., s / 6., w);
  }
  float skyShare(vec3 p){ float v = 1.; for (int i = 0; i < ${COVERS}; i++) { vec3 a = clamp((p - coverMin[i] + .12) * coverEdge[i], 0., 1.) * clamp((coverMax[i] + .12 - p) * coverEdge[i], 0., 1.); v *= mix(1., coverSky[i], a.x * a.z * step(coverMin[i].y, p.y) * step(p.y, coverMax[i].y)); } return v; }
  vec3 haze(vec3 c, vec3 p){
    vec3 v = p - cameraPosition; float d = length(v); v /= d; float f = 1. - exp(-d * hazeK - pow(d * hazeK * .55, 2.));
    float s = max(dot(v, sunDir), 0.); return mix(c, hazeColor + hazeSun * (pow(s, 5.) * .30 + pow(s, 40.) * .35), f);
  }`;

export interface Dress {
  /** Extra declarations and code pieces for the fragment shader. */
  head?: string; colour?: string; rough?: string; normal?: string; uniforms?: Record<string, IUniform>;
  /** Vertex additions. `transformed` is ready. */
  vhead?: string; vertex?: string;
  /** Replaces the position before projection. */
  place?: string;
  /** Baked sun on this surface, as an expression. Defaults to the valley shadow. */
  sun?: string; key: string;
}
/** Adds the world's light, haze and shadows to a built-in material. */
export function dress<M extends Material>(m: M, o: Dress): M {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, shared, o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vNw;\n${o.vhead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.place ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w_ = vec4(transformed, 1.); vec3 n_ = objectNormal;
        #ifdef USE_INSTANCING
          w_ = instanceMatrix * w_; n_ = mat3(instanceMatrix) * n_;
        #endif
        vW = (modelMatrix * w_).xyz; vNw = mat3(modelMatrix) * n_; }
        ${o.vertex ?? ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vNw;\n${common()}\n${o.head ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.colour ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal ?? ''}`)
      .replace('#include <lights_fragment_begin>', `float valleySun = ${o.sun ?? 'farSun(vW, .0011)'}, roofShare = skyShare(vW);\n` + LIGHTS)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef RE_IndirectDiffuse
          irradiance *= roofShare;
        #endif
        #ifdef RE_IndirectSpecular
          radiance *= roofShare;
        #endif`)
      .replace('#include <opaque_fragment>', 'outgoingLight = haze(outgoingLight, vW);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `dress-${o.key}`;
  return m;
}
// The sun is the only directional light: after its own near shadow, add the valley-wide one
const LIGHTS = ShaderChunk.lights_fragment_begin.replace(/(directLight\.color\s*\*=\s*\(\s*directLight\.visible\s*&&\s*receiveShadow\s*\)\s*\?\s*getShadow\(\s*directionalShadowMap[^;]*;\s*#endif)/, '$1\n#if NUM_DIR_LIGHTS > 0\ndirectLight.color *= valleySun;\n#endif\n');
if (!LIGHTS.includes('valleySun')) console.warn('The sun shadow hook did not match this version of three.js');

export const lay = (t: Texture, metres: number): Texture => { const c = t.clone(); c.repeat.set(1 / metres, 1 / metres); return c; };
/** A scanned surface tiled in metres. Large blotches hide the repeat, and snow lies where `cap` says it can. */
export function scanned(maps: Maps, metres: number, o: { tint?: number; metal?: number; rough?: number; bump?: number; cap?: boolean; snow?: Maps; /** The vertices carry tint and corner shade. */ colours?: boolean } = {}): MeshStandardMaterial {
  const r = lay(maps.r, metres), m = new MeshStandardMaterial({ map: lay(maps.c, metres), normalMap: lay(maps.n, metres), roughnessMap: r, aoMap: r, metalness: o.metal ?? 0, roughness: o.rough ?? 1, color: o.tint ?? 0xffffff, vertexColors: !!o.colours });
  if (o.metal) m.metalnessMap = r;
  m.normalScale.setScalar(o.bump ?? 1);
  const cap = !!o.cap && !!o.snow;
  return dress(m, {
    key: `scan-${cap}-${!!o.colours}`, uniforms: cap ? { tSnow: { value: o.snow!.c }, tSnowN: { value: o.snow!.n } } : {},
    vhead: cap ? 'attribute float cap; varying float vCap;' : '', vertex: cap ? 'vCap = cap;' : '',
    head: cap ? 'varying float vCap; uniform sampler2D tSnow, tSnowN; float lies;' : '',
    colour: `{ vec2 g_ = abs(vNw.y) > .6 ? vW.xz : vec2(vW.x + vW.z, vW.y); vec4 z_ = texture2D(tNoise, g_ / 17.); diffuseColor.rgb *= .74 + .5 * mix(z_.r, z_.b, .4); }
      ${cap ? 'vec4 q_ = texture2D(tNoise, vW.xz / 6.); lies = smoothstep(.42, .62, vCap * (.34 + .55 * q_.b + .4 * q_.g)); diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSnow, vW.xz / 2.3).rgb, lies);' : ''}`,
    rough: cap ? 'roughnessFactor = mix(roughnessFactor, .82, lies);' : '',
    normal: cap ? 'normal = normalize(mix(normal, (viewMatrix * vec4(normalize(vec3(0., 1., 0.) + vec3(1., 0., 1.) * (texture2D(tSnowN, vW.xz / 2.3).xzy * 2. - 1.) * vec3(.8, 0., .8)), 0.)).xyz, lies));' : '',
  });
}

/** Painted or bare parts with colour in the vertices, worn unevenly. */
export function painted(rough = 0.7, metal = 0): MeshStandardMaterial {
  return dress(new MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }), { key: 'painted', colour: '{ vec2 g_ = vec2(vW.x + vW.z, vW.y); diffuseColor.rgb *= .62 + .75 * mix(texture2D(tNoise, g_ / 1.9).a, texture2D(tNoise, g_ / .45).a, .5); }', rough: 'roughnessFactor = clamp(roughnessFactor + (texture2D(tNoise, vec2(vW.x + vW.z, vW.y) / 1.1).a - .5) * .35, .05, 1.);' });
}
