import { describe, expect, it } from 'vitest';
import { defaultKeys, defaults, parseSettings } from '../src/core/settings';
import { StateMachine } from '../src/core/state';

describe('saved settings', () => {
  it.each([null, '', '{', 'null', '[]', '{"v":99,"s":{}}', '{"v":1,"s":null}', '{"v":1,"s":{"fov":"wide","keys":7}}'])('survive %s', (t) => { expect(parseSettings(t)).toEqual(defaults()); });
  it('keep good fields and clamp wild ones', () => {
    const s = parseSettings(JSON.stringify({ v: 1, s: { fov: 900, volume: 0.3, quality: 'ultra', keys: { fire: 'KeyP', nope: 'KeyO' } } }));
    expect([s.fov, s.volume, s.quality, s.keys.fire, s.keys.aim]).toEqual([110, 0.3, 'medium', 'KeyP', 'Mouse2']);
  });
  it('no default key is Ctrl or shared', () => { const k = Object.values(defaultKeys); expect(new Set(k).size).toBe(k.length); expect(k.join()).not.toMatch(/Control/); });
});
describe('state machine', () => {
  it('refuses jumps that make no sense', () => {
    const m = new StateMachine(); expect(m.go('PLAYING')).toBe(false); expect(m.go('MENU')).toBe(true); expect(m.go('PAUSED')).toBe(false);
    expect(m.go('LOADING') && m.go('PLAYING') && m.go('DEAD') && m.go('PLAYING') && m.go('PAUSED') && m.go('MENU')).toBe(true);
  });
});
