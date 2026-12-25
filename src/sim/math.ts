export interface V3 { x: number; y: number; z: number }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const set = (o: V3, x: number, y: number, z: number): V3 => { o.x = x; o.y = y; o.z = z; return o; };
export const copy = (o: V3, a: V3): V3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3): number => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const normalize = (a: V3): V3 => {
  const l = len(a) || 1;
  a.x /= l; a.y /= l; a.z /= l;
  return a;
};

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
export const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);
/** Frame-rate independent exponential approach. */
export const damp = (v: number, target: number, rate: number, dt: number): number =>
  target + (v - target) * Math.exp(-rate * dt);

export const DEG = Math.PI / 180;

/** Yaw 0 looks down -Z, positive yaw turns left, positive pitch looks up. */
export const dirFromAngles = (o: V3, yaw: number, pitch: number): V3 => {
  const c = Math.cos(pitch);
  return set(o, -Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
};
