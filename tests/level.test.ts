import { describe, expect, it } from 'vitest';
import { validateLevel } from '../src/world/schema';
import { blank, yard } from './helpers';

describe('level files', () => {
  it('the yard is valid', () => expect(validateLevel(yard)).toEqual([]));
  it('reports every mistake at once', () => {
    const f = blank([{ s: 'box', p: [0, 0, 0], d: [1, 1, 0], m: 'cheese' as never }]);
    f.ziplines.push({ id: 'z', a: [0, 1, 0], b: [0, 5, 9] });
    expect(validateLevel(f).length).toBe(3);
  });
  it('refuses things that are not levels', () => { expect(validateLevel(null).length).toBe(1); expect(validateLevel({}).length).toBeGreaterThan(5); });
});
