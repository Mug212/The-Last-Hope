import { Color, DataTexture, DataUtils, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshLambertMaterial, MeshStandardMaterial, RepeatWrapping, RGBAFormat, ShaderChunk, Vector2, Vector3, Vector4, type IUniform, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Maps } from './assets';
import { SUN_DIR } from '../world/sun';

/** Direction towards the photographed sun. The mountains' baked shadows and the sky use the same one. */
export const SUN = new Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
export const SUN_COLOR = new Color(1, 0.83, 0.64);
export const SUN_POWER = 5.2;
export const SKY_GAIN = 1.0;
/** The half moon stands where the sun stood in the photograph, so baked shadows still hold. */
export const MOON = new Color(0.60, 0.74, 1);
export const MOON_POWER = 0.34;
export const NIGHT_SKY = 0.055;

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
  skyUp: { value: new Color() }, skyDown: { value: new Color() }, nearC: { value: new Vector3() }, eye: { value: new Vector3() }, treeD: { value: 40 }, sunDir: { value: SUN }, hazeColor: { value: new Color(0.30, 0.315, 0.36) }, hazeSun: { value: new Color(0.95, 0.66, 0.42) }, hazeK: { value: 0.00030 },
  /** 1 at night. The lamps' light, the roofs as a picture, and the lamps of the truck. */
  night: { value: 0 }, tLamps: { value: null }, lampBox: { value: new Vector4() }, lampOn: { value: 0 }, lampWarm: { value: new Color(1, 0.66, 0.34).multiplyScalar(2.3) }, lampCool: { value: new Color(0.80, 0.92, 1).multiplyScalar(1.9) }, tCover: { value: null }, coverBox: { value: new Vector4() }, beamP: { value: new Vector3() }, beamD: { value: new Vector3(0, 0, -1) }, beamK: { value: 0 },
};
/** Weak graphics chips get shorter shaders. Set once, before anything is compiled. */
let lean = false, mapped = false, dark = false;
/** Roofs past this many come as a picture from `coverMap`. */
export const manyRoofs = (n: number): boolean => n > COVERS;
export function setupShading(covers: { min: number[]; max: number[]; sky: number }[], low = false, night = false): void {
  lean = low; mapped = manyRoofs(covers.length); dark = night; shared.night!.value = night ? 1 : 0;
  shared.tNoise!.value ??= noiseTexture();
  covers.slice(0, COVERS).forEach((c, i) => { (shared.coverMin!.value as Vector3[])[i]!.fromArray(c.min); (shared.coverMax!.value as Vector3[])[i]!.fromArray(c.max); (shared.coverSky!.value as number[])[i] = c.sky; (shared.coverEdge!.value as number[])[i] = c.sky < 0.3 ? 8 : 1.8; /* sharp inside walls, soft under an open roof */ });
}

/** In moonlight an eye sees shapes and hardly any colour. Lamplight brings it back. */
const EYES = `float byLamp = 0.;
  vec3 moonEyes(vec3 c){
    #ifdef NIGHT
      float y = dot(c, vec3(.22, .70, .08)); return mix(vec3(y) * vec3(1.02, 1.14, 1.42), c, .22 + .78 * max(byLamp, smoothstep(.012, .11, y)));
    #else
      return c;
    #endif
  }`;
/** The same for a material that takes no other part in the valley's light, like the gun in his hands. */
export function nightEyes(m: Material): void {
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, r) => { before(s, r); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define NIGHT\n${EYES}`).replace('#include <opaque_fragment>', 'outgoingLight = moonEyes(outgoingLight);\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => `eyes-${key}`; m.needsUpdate = true;
}

export const common = (): string => (lean ? '\n#define LEAN\n' : '') + (mapped ? '\n#define ROOFMAP\n' : '') + (dark ? '\n#define NIGHT\n' : '') + COMMON;
const COMMON = /* glsl */`
  uniform highp sampler2D tFar; uniform sampler2D tNoise; uniform mat4 mFar; uniform vec2 farTexel; uniform vec3 coverMin[${COVERS}], coverMax[${COVERS}]; uniform float coverSky[${COVERS}], coverEdge[${COVERS}];
  uniform vec3 skyUp, skyDown, nearC, sunDir, hazeColor, hazeSun; uniform float hazeK;
  ${EYES}
  float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  /** Sun reaching a point past every tree and building in the valley. Softer with distance from the caster is not needed: the sun is low and hazy. */
  float farSun(vec3 p, float bias){
    #ifdef LEAN
      float w = 1.;
    #else
      vec3 k = p - nearC; float w = smoothstep(31., 37., length(k - sunDir * dot(k, sunDir))); if (w <= 0.) return 1.;
    #endif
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
  #ifdef ROOFMAP
  uniform sampler2D tCover; uniform vec4 coverBox;
  float skyShare(vec3 p){ vec2 u = (p.xz - coverBox.xy) * coverBox.zw; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 1.; vec4 t = texture2D(tCover, u) * 255.; return p.y > t.g * .25 - 8. && p.y < t.b * .25 - 8. ? t.r / 255. : 1.; }
  #else
  float skyShare(vec3 p){ float v = 1.; for (int i = 0; i < ${COVERS}; i++) { vec3 a = clamp((p - coverMin[i] + .12) * coverEdge[i], 0., 1.) * clamp((coverMax[i] + .12 - p) * coverEdge[i], 0., 1.); v *= mix(1., coverSky[i], a.x * a.z * step(coverMin[i].y, p.y) * step(p.y, coverMax[i].y)); } return v; }
  #endif
  #ifdef NIGHT
  uniform sampler2D tLamps; uniform vec4 lampBox; uniform float lampOn, beamK; uniform vec3 lampWarm, lampCool, beamP, beamD;
  /** Light of the lamps here on a surface that faces n, and of the truck's two slits. */
  vec3 lampLight(vec3 p, vec3 n){
    vec3 sum = vec3(0.); vec2 u = (p.xz + n.xz * .26 - lampBox.xy) * lampBox.zw;
    if (lampOn > .5 && u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) {
      vec4 t = texture2D(tLamps, u); float h = t.a * 63.75, i = t.b * t.b * 2. * smoothstep(h + .5, h + .1, p.y) * smoothstep(h - 7.5, h - 6., p.y);
      vec3 l = normalize(vec3((t.r * 255. - 128.) * .25, max(.3, h - p.y), (t.g * 255. - 128.) * .25)); sum = mix(lampWarm, lampCool, step(9., h) * step(h, 14.)) * i * (.20 + .80 * clamp((dot(n, l) + .3) / 1.3, 0., 1.));
    }
    if (beamK > 0.) { vec3 v = p - beamP; float d = length(v); v /= d; sum += vec3(1., .84, .58) * beamK * smoothstep(.86, .985, dot(v, beamD)) / (1. + d * d * .018) * smoothstep(42., 18., d) * clamp(-dot(n, v) + .12, 0., 1.); }
    byLamp = smoothstep(.02, .22, dot(sum, vec3(.33))); return sum;
  }
  #endif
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
  /** Leaves and grass: their soft normals would mirror the pale sky at every edge, as if they were wet. */
  matt?: boolean;
}
/** Light from the whole sky as two colours, for the short shader. */
export function skyTint(faces: { mipmaps: { data: Uint16Array }[] }[], power: number): void {
  const mean = (f: number, out: Color): void => { const d = faces[f]!.mipmaps.at(-1)!.data, n = d.length / 4, c = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k]! += DataUtils.fromHalfFloat(d[i * 4 + k]!) / n; out.setRGB(c[0]!, c[1]!, c[2]!).multiplyScalar(Math.PI * power); };
  mean(2, shared.skyUp!.value as Color); mean(3, shared.skyDown!.value as Color);
}
/** On weak chips every world material loses its small bumps and shine: about a quarter of the work, and a much shorter shader to build. */
function lighter(m: MeshStandardMaterial): MeshLambertMaterial {
  const l = new MeshLambertMaterial({ map: m.map, color: m.color, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, vertexColors: m.vertexColors, alphaTest: m.alphaTest, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }); l.name = m.name; return l;
}
/** Adds the world's light, haze and shadows to a built-in material. The result may be a new, lighter material: use what comes back. */
export function dress<M extends Material>(given: M, o: Dress): M {
  const plain = lean && given instanceof MeshStandardMaterial, m = (plain ? lighter(given) : given) as M;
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
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${plain ? '#define metalnessFactor 0.' : ''}\nvarying vec3 vW; varying vec3 vNw;\n${common()}\n${o.head ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.colour ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal ?? ''}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${o.matt && !plain ? 'material.specularColor = material.specularColorBlended = vec3(.012); material.specularF90 = .05;' : ''}`)
      .replace('#include <lights_fragment_begin>', `float valleySun = ${o.sun ?? 'farSun(vW, .0011)'}, roofShare = skyShare(vW);\n` + LIGHTS + `
#ifdef NIGHT
  reflectedLight.directDiffuse += diffuseColor.rgb * (1. - .6 * metalnessFactor) * .3183 * lampLight(vW, inverseTransformDirection(normal, viewMatrix));
#endif
`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef RE_IndirectDiffuse
          ${plain ? 'irradiance += mix(skyDown, skyUp, inverseTransformDirection(normal, viewMatrix).y * .5 + .5);' : ''}
          irradiance *= roofShare;
        #endif
        #ifdef RE_IndirectSpecular
          radiance *= roofShare;
        #endif`)
      .replace('#include <opaque_fragment>', 'outgoingLight = moonEyes(haze(outgoingLight, vW));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `dress-${o.key}-${dark}-${mapped}`;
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
