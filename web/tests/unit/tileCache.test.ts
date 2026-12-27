import { describe, expect, it } from 'vitest';
import { TileCache, type TileImage } from '../../src/map/tileCache';
import { META_BUFFER_BYTES } from '../../src/world/chunkMeta';

class FakeTileImage implements TileImage {
  readonly width: number;
  readonly height: number;
  closed = false;

  constructor(size: number) {
    this.width = size;
    this.height = size;
  }

  close(): void {
    this.closed = true;
  }
}

describe('TileCache', () => {
  it('evicts oldest off-screen fullBitmap while retaining lodBitmap and meta', () => {
    const cache = new TileCache<FakeTileImage>(2);
    const lodA = new FakeTileImage(64);
    const fullA = new FakeTileImage(512);
    const lodB = new FakeTileImage(64);
    const fullB = new FakeTileImage(512);
    const lodC = new FakeTileImage(64);
    const fullC = new FakeTileImage(512);

    cache.setTile('0,0', lodA, fullA, new ArrayBuffer(META_BUFFER_BYTES));
    cache.setTile('1,0', lodB, fullB, new ArrayBuffer(META_BUFFER_BYTES));
    cache.touchFull('0,0');
    cache.setTile('2,0', lodC, fullC, new ArrayBuffer(META_BUFFER_BYTES));

    expect(cache.fullCount()).toBe(2);
    expect(cache.lodCount()).toBe(3);

    expect(fullB.closed).toBe(true);
    expect(lodB.closed).toBe(false);
    expect(cache.get('1,0')?.fullBitmap).toBeNull();
    expect(cache.get('1,0')?.lodBitmap).toBe(lodB);
    expect(fullA.closed).toBe(false);
    expect(fullC.closed).toBe(false);
  });

  it('never evicts fullBitmap for currently visible regions', () => {
    const cache = new TileCache<FakeTileImage>(1);
    const fullA = new FakeTileImage(512);
    const fullB = new FakeTileImage(512);

    cache.setTile('0,0', new FakeTileImage(64), fullA, new ArrayBuffer(META_BUFFER_BYTES));
    cache.setTile(
      '1,0',
      new FakeTileImage(64),
      fullB,
      new ArrayBuffer(META_BUFFER_BYTES),
      new Set(['0,0', '1,0']),
    );

    expect(fullA.closed).toBe(false);
    expect(fullB.closed).toBe(false);
    expect(cache.fullCount()).toBe(2);

    const evicted = cache.evictFullIfNeeded(new Set(['1,0']));
    expect(evicted).toBe(1);
    expect(fullA.closed).toBe(true);
    expect(fullB.closed).toBe(false);
  });

  it('records region errors, clears them on success, and disposes all bitmaps', () => {
    const cache = new TileCache<FakeTileImage>(4);
    cache.setError('-1,2', 'corrupt mca');
    expect(cache.getError('-1,2')).toBe('corrupt mca');

    const lod = new FakeTileImage(64);
    const full = new FakeTileImage(512);
    cache.setTile('-1,2', lod, full, new ArrayBuffer(META_BUFFER_BYTES));
    expect(cache.getError('-1,2')).toBeUndefined();

    cache.dispose();
    expect(lod.closed).toBe(true);
    expect(full.closed).toBe(true);
    expect(cache.lodCount()).toBe(0);
    expect(cache.fullCount()).toBe(0);
  });

  it('clearBitmaps closes and nulls bitmaps while preserving scanned chunk metadata', () => {
    const cache = new TileCache<FakeTileImage>(4);
    const lod = new FakeTileImage(64);
    const full = new FakeTileImage(512);
    const metaBuf = new ArrayBuffer(META_BUFFER_BYTES);
    cache.setTile('0,0', lod, full, metaBuf);
    cache.setError('1,0', 'transient error');

    const metaBefore = cache.get('0,0')?.meta;
    cache.clearBitmaps();

    expect(lod.closed).toBe(true);
    expect(full.closed).toBe(true);
    expect(cache.lodCount()).toBe(0);
    expect(cache.fullCount()).toBe(0);
    expect(cache.getError('1,0')).toBeUndefined();
    expect(cache.get('0,0')?.lodBitmap).toBeNull();
    expect(cache.get('0,0')?.fullBitmap).toBeNull();
    expect(cache.get('0,0')?.meta).toBe(metaBefore);
  });
});
