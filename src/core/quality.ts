export type Level = 'low' | 'medium' | 'high';

/** What to start with on this computer, from the name the driver gives its chip and the memory the browser reports. */
export function guessLevel(chip: string, memoryGb = 8, cores = 8): Level {
  const c = chip.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render|microsoft basic/.test(c)) return 'low';
  if (/\brtx\s*(30[678]|40|50|a[4-6])|\brx\s*(6[7-9]|7[7-9]|9)\d\d|\barc.{0,8}[ab]7|apple m\d+ (pro|max|ultra)/.test(c)) return memoryGb >= 8 ? 'high' : 'medium';
  if (/geforce|nvidia|quadro|radeon (rx|pro)|\brx\s*\d{3,4}|\barc.{0,8}[ab]\d|apple m\d/.test(c)) return memoryGb >= 8 && cores >= 4 ? 'medium' : 'low';
  return 'low'; // integrated, mobile or unnamed: light first, never a slide show
}
export function chipName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); if (!gl) return '';
    const e = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return name;
  } catch { return ''; }
}
export const startLevel = (asked: Level | 'auto'): Level => (asked === 'auto' ? guessLevel(chipName(), (navigator as { deviceMemory?: number }).deviceMemory, navigator.hardwareConcurrency) : asked);

/** Picture sizes from full to smallest, as a share of the level's own. */
export const STEPS = [1, 0.88, 0.77, 0.67, 0.58] as const;
const LOOK = 3, SETTLE = 1.2, CALM = 25;
/**
 * Makes the picture smaller when the computer cannot keep up, and larger again only once it has been calm for long.
 * A size that failed twice is never tried again, so it cannot swing back and forth.
 */
export class Governor {
  step = 0;
  private t = 0; private n = 0; private wait = SETTLE; private calm = 0; private failed = STEPS.map(() => 0); private before = 0; private stuck = false;
  constructor(private want = 60) {}
  get scale(): number { return STEPS[this.step]!; }
  /** Frames per second to aim for. */
  target(fps: number): void { if (fps !== this.want) { this.want = fps; this.restart(); } }
  restart(): void { this.t = this.n = this.calm = this.before = 0; this.wait = SETTLE; this.stuck = false; this.failed.fill(0); }
  /** After a pause or a loading hitch the last seconds say nothing. */
  forget(): void { this.t = this.n = 0; this.wait = SETTLE; }
  /** One drawn frame that took `dt` seconds. True when the picture size changed. */
  frame(dt: number): boolean {
    if (dt > 0.35) { this.forget(); return false; } // the tab was away
    if (this.wait > 0) { this.wait -= dt; return false; }
    this.t += dt; this.n++; if (this.t < LOOK) return false;
    const mean = this.t / this.n, slow = mean > 1.12 / this.want; this.t = this.n = 0;
    if (this.before && !this.stuck) { // did the last step help at all? If the processor is the brake, a blurred picture is no use
      const gain = this.before / mean; this.before = 0;
      if (gain < 1.05 && slow) { this.stuck = true; this.step--; this.wait = SETTLE; return true; }
    }
    if (slow) {
      this.calm = 0; if (this.stuck || this.step >= STEPS.length - 1) return false;
      this.failed[this.step]!++; this.before = mean; this.step++; this.wait = SETTLE; return true;
    }
    this.calm += LOOK;
    if (this.step > 0 && this.calm >= CALM && this.failed[this.step - 1]! < 2) { this.calm = 0; this.step--; this.wait = SETTLE; return true; }
    return false;
  }
}

/** Lets a fast screen skip frames, so a quiet scene does not run the chip hot. */
export class Limiter {
  private due = 0;
  /** True when this screen refresh should draw. `fps` 0 draws them all. */
  ready(now: number, fps: number): boolean {
    if (!fps) return true; const gap = 1000 / fps;
    if (now < this.due - gap * 0.2) return false;
    this.due = now - this.due > gap ? now + gap : this.due + gap; return true;
  }
}
