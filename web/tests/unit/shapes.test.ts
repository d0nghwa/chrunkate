import { describe, expect, it } from 'vitest';
import {
  brushStampChunks,
  chunkToRegionSlot,
  circleChunks,
  lineChunks,
  rectChunks,
} from '../../src/edit/shapes';

describe('shape chunk geometry', () => {
  it('maps positive and negative chunk coordinates to region keys and slots', () => {
    expect(chunkToRegionSlot(0, 0)).toEqual({ rx: 0, rz: 0, key: '0,0', slot: 0 });
    expect(chunkToRegionSlot(31, 31)).toEqual({ rx: 0, rz: 0, key: '0,0', slot: 1023 });
    expect(chunkToRegionSlot(-1, -1)).toEqual({ rx: -1, rz: -1, key: '-1,-1', slot: 1023 });
    expect(chunkToRegionSlot(-32, -33)).toEqual({ rx: -1, rz: -2, key: '-1,-2', slot: 31 * 32 });
  });

  it('produces inclusive rectangles regardless of drag direction', () => {
    const forward = rectChunks({ cx: -2, cz: 1 }, { cx: 0, cz: 2 });
    const reverse = rectChunks({ cx: 0, cz: 2 }, { cx: -2, cz: 1 });
    expect(forward).toEqual(reverse);
    expect(forward).toHaveLength(6);
    expect(forward[0]).toEqual({ cx: -2, cz: 1 });
    expect(forward[5]).toEqual({ cx: 0, cz: 2 });
  });

  it('produces symmetric Euclidean circles including zero-radius click', () => {
    expect(circleChunks({ cx: 5, cz: -3 }, { cx: 5, cz: -3 })).toEqual([{ cx: 5, cz: -3 }]);

    const radius2 = circleChunks({ cx: 0, cz: 0 }, { cx: 2, cz: 0 });
    expect(radius2).toHaveLength(13);
    for (const pt of radius2) {
      expect(pt.cx * pt.cx + pt.cz * pt.cz).toBeLessThanOrEqual(4);
    }
  });

  it('builds circular brush stamps and rejects invalid radius', () => {
    expect(brushStampChunks({ cx: 3, cz: 4 }, 1)).toEqual([{ cx: 3, cz: 4 }]);
    expect(brushStampChunks({ cx: 0, cz: 0 }, 2)).toHaveLength(9);
    expect(() => brushStampChunks({ cx: 0, cz: 0 }, 0)).toThrow(RangeError);
  });

  it('interpolates gap-free Bresenham lines between distant chunks', () => {
    const pts = lineChunks({ cx: 0, cz: 0 }, { cx: 4, cz: 2 });
    expect(pts[0]).toEqual({ cx: 0, cz: 0 });
    expect(pts[pts.length - 1]).toEqual({ cx: 4, cz: 2 });
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1]!;
      const cur = pts[i]!;
      expect(Math.abs(cur.cx - prev.cx)).toBeLessThanOrEqual(1);
      expect(Math.abs(cur.cz - prev.cz)).toBeLessThanOrEqual(1);
    }
  });
});
