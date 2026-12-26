import { afterEach, describe, expect, it } from 'vitest';
import { WorkerPool } from '../../src/workers/pool';
import { ChunkMetaView } from '../../src/world/chunkMeta';
import { LOD_TILE_SIZE, REGION_BLOCKS, REGION_CHUNKS } from '../../src/world/types';
import {
  FIXTURE_LEVEL_URL,
  FIXTURE_REGION_NEG1_POS1_URL,
  FIXTURE_REGION_NEG2_NEG2_URL,
  fetchFixtureBytes,
} from './fixtures';

const DV_26_3 = 5023;
const DV_26_4_1 = 5141;

describe('WorkerPool + WASM integration', () => {
  const pools: WorkerPool[] = [];

  afterEach(() => {
    while (pools.length > 0) {
      pools.pop()?.terminate();
    }
  });

  function createPool(size = 2): WorkerPool {
    const pool = new WorkerPool(size);
    pools.push(pool);
    return pool;
  }

  it('parses real MC 26.4.1 level.dat inside a module Web Worker', async () => {
    const pool = createPool(1);
    const bytes = await fetchFixtureBytes(FIXTURE_LEVEL_URL);
    const info = await pool.parseLevel(bytes);

    expect(info.levelName).toBe('Build');
    expect(info.dataVersion).toBe(DV_26_4_1);
    expect(info.versionName).toBe('26.4.1');
    expect(info.spawnX).toBe(0);
    expect(info.spawnY).toBe(0);
    expect(info.spawnZ).toBe(0);
    expect(info.spawnDimension).toBe('minecraft:overworld');
    expect(info.versionHistory).toEqual([DV_26_3, DV_26_4_1]);
    expect(info.lastPlayed).toBe(1_797_920_808_779);
  });

  it('renders LOD-only and full-detail region tiles with exact ChunkMeta counts', async () => {
    const pool = createPool(2);
    const [lodBytes, fullBytes] = await Promise.all([
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
    ]);

    const [lodOnly, withFull] = await Promise.all([
      pool.renderRegion(lodBytes, false),
      pool.renderRegion(fullBytes, true),
    ]);

    try {
      expect(lodOnly.lodBitmap.width).toBe(LOD_TILE_SIZE);
      expect(lodOnly.lodBitmap.height).toBe(LOD_TILE_SIZE);
      expect(lodOnly.fullBitmap).toBeNull();

      expect(withFull.lodBitmap.width).toBe(LOD_TILE_SIZE);
      expect(withFull.fullBitmap?.width).toBe(REGION_BLOCKS);
      expect(withFull.fullBitmap?.height).toBe(REGION_BLOCKS);

      const meta = new ChunkMetaView(withFull.metaBuffer);
      let existing = 0;
      let fullStatus = 0;
      let dv5023 = 0;
      let dv5141 = 0;

      for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
        if (!meta.exists(slot)) {
          continue;
        }
        existing += 1;
        if (meta.isFullStatus(slot)) {
          fullStatus += 1;
        }
        if (meta.dataVersion(slot) === DV_26_3) dv5023 += 1;
        if (meta.dataVersion(slot) === DV_26_4_1) dv5141 += 1;
      }

      expect(existing).toBe(344);
      expect(fullStatus).toBe(16);
      expect(dv5023).toBe(7);
      expect(dv5141).toBe(337);
    } finally {
      lodOnly.lodBitmap.close();
      withFull.lodBitmap.close();
      withFull.fullBitmap?.close();
    }
  });

  it('propagates CoreError on corrupt inputs without poisoning the worker', async () => {
    const pool = createPool(1);
    const badMca = new Uint8Array([1, 2, 3, 4]).buffer;

    await expect(pool.renderRegion(badMca, true)).rejects.toThrow(/Anvil header/i);

    const validBytes = await fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL);
    const result = await pool.renderRegion(validBytes, false);
    try {
      const meta = new ChunkMetaView(result.metaBuffer);
      let count = 0;
      for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
        if (meta.exists(slot)) {
          count += 1;
        }
      }
      expect(count).toBe(135);
    } finally {
      result.lodBitmap.close();
      result.fullBitmap?.close();
    }
  });

  it('handles repeated renders cleanly without WASM memory corruption', async () => {
    const pool = createPool(2);
    const template = new Uint8Array(await fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL));
    const iterations = 20;

    const jobs = Array.from({ length: iterations }, () => {
      const copy = new Uint8Array(template.byteLength);
      copy.set(template);
      return pool.renderRegion(copy.buffer, true);
    });

    const results = await Promise.all(jobs);
    for (const res of results) {
      expect(res.fullBitmap?.width).toBe(REGION_BLOCKS);
      res.lodBitmap.close();
      res.fullBitmap?.close();
    }
  });

  it('scans region metadata via scanRegionMeta identically to renderRegion', async () => {
    const pool = createPool(2);
    const [scanBytes, renderBytes] = await Promise.all([
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
    ]);

    const [scannedBuf, rendered] = await Promise.all([
      pool.scanRegionMeta(scanBytes),
      pool.renderRegion(renderBytes, false),
    ]);

    try {
      expect(new Uint8Array(scannedBuf)).toEqual(new Uint8Array(rendered.metaBuffer));
    } finally {
      rendered.lodBitmap.close();
      rendered.fullBitmap?.close();
    }
  });
});
