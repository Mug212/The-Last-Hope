export const TICK = 1 / 60;

/** Fixed-step accumulator. Rendering interpolates between the last two ticks with the returned alpha. */
export class FixedLoop {
  private acc = 0;
  constructor(private readonly maxSteps = 6) {}
  advance(realDt: number, step: () => void): number {
    this.acc += Math.min(Math.max(realDt, 0), 0.25);
    let n = 0;
    while (this.acc >= TICK - 1e-9) {
      if (n++ >= this.maxSteps) { this.acc = 0; break; } // too slow to keep up: slow time, never spiral
      step();
      this.acc -= TICK;
    }
    return Math.min(Math.max(this.acc / TICK, 0), 1);
  }
  reset(): void { this.acc = 0; }
}
