import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { SelectionStore, setMaskBit } from '../../src/edit/selectionStore';
import { WorkerPool } from '../../src/workers/pool';
import { ChunkMetaView } from '../../src/world/chunkMeta';
import { exportWorldToOpfsZip } from '../../src/world/exporter';
import { FileListWorldSource } from '../../src/world/fileListSource';
import { REGION_CHUNKS, REGION_CHUNKS_SIDE } from '../../src/world/types';
import {
  FIXTURE_ENTITIES_NEG2_NEG1_URL,
  FIXTURE_LEVEL_URL,
  FIXTURE_POI_POS1_NEG1_URL,
  FIXTURE_REGION_NEG1_POS1_URL,
  FIXTURE_REGION_NEG2_NEG2_URL,
  fetchFixtureBytes,
} from './fixtures';

const DV_26_3 = 5023;
const DV_26_4_1 = 5141;

function makeRelativeFile(relativePath: string, bytes: ArrayBuffer | Uint8Array): File {
  const name = relativePath.split('/').pop() ?? relativePath;
  const payload = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes;
  const file = new File([payload], name);
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath, configurable: true });
  return file;
}

describe('OPFS-staged store-only .zip export (Chromium integration)', () => {
  const cleanups: (() => Promise<void> | void)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('streams untouched files, compacts selected regions/entities/poi, omits deleted files, and produces a valid .zip', async () => {
    const [levelBuf, rNeg2Buf, rNeg1Buf, entBuf, poiBuf] = await Promise.all([
      fetchFixtureBytes(FIXTURE_LEVEL_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL),
      fetchFixtureBytes(FIXTURE_ENTITIES_NEG2_NEG1_URL),
      fetchFixtureBytes(FIXTURE_POI_POS1_NEG1_URL),
    ]);

    const pool = new WorkerPool(2);
    cleanups.push(() => pool.terminate());

    const opfsFileName = `chrunkate-test-${Date.now()}-${Math.random().toString(16).slice(2)}.zip`;
    cleanups.push(async () => {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(opfsFileName).catch(() => undefined);
    });

    const scannedNeg2 = new ChunkMetaView(await pool.scanRegionMeta(rNeg2Buf.slice(0)));
    const selection = new SelectionStore();
    const dv5023Coords: { cx: number; cz: number }[] = [];
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (scannedNeg2.exists(slot) && scannedNeg2.dataVersion(slot) === DV_26_3) {
        const localCx = slot % REGION_CHUNKS_SIDE;
        const localCz = Math.floor(slot / REGION_CHUNKS_SIDE);
        dv5023Coords.push({
          cx: -2 * REGION_CHUNKS_SIDE + localCx,
          cz: -2 * REGION_CHUNKS_SIDE + localCz,
        });
      }
    }
    expect(dv5023Coords).toHaveLength(7);

    const allMask = new Uint8Array(128);
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      setMaskBit(allMask, slot, true);
    }
    selection.applyChunks('minecraft:overworld', dv5023Coords, 'add');
    selection.applyRegionMasks(
      'minecraft:overworld',
      new Map([
        ['-1,1', allMask],
        ['-2,-1', allMask],
      ]),
      'add',
    );

    const deletedMccCoord = dv5023Coords[0]!;
    const extraBytes = new Uint8Array([42, 43, 44, 45]);
    const keptMccBytes = new Uint8Array([9, 8, 7]);
    const source = new FileListWorldSource([
      makeRelativeFile('Build/level.dat', levelBuf),
      makeRelativeFile('Build/session.lock', new Uint8Array([1, 2, 3])),
      makeRelativeFile('Build/data/minecraft/extra.dat', extraBytes),
      makeRelativeFile('Build/dimensions/minecraft/overworld/region/r.-2.-2.mca', rNeg2Buf),
      makeRelativeFile('Build/dimensions/minecraft/overworld/region/r.-1.1.mca', rNeg1Buf),
      makeRelativeFile('Build/dimensions/minecraft/overworld/entities/r.-2.-1.mca', entBuf),
      makeRelativeFile('Build/dimensions/minecraft/overworld/poi/r.1.-1.mca', poiBuf),
      makeRelativeFile(
        `Build/dimensions/minecraft/overworld/region/c.${deletedMccCoord.cx}.${deletedMccCoord.cz}.mcc`,
        new Uint8Array([99, 98, 97]),
      ),
      makeRelativeFile('Build/dimensions/minecraft/overworld/region/c.0.0.mcc', keptMccBytes),
    ]);

    const progressUpdates: { completed: number; total: number }[] = [];
    const { file, fileName, summary } = await exportWorldToOpfsZip({
      source,
      pool,
      selection,
      levelName: 'Build',
      opfsFileName,
      onProgress: (p) => progressUpdates.push(p),
    });

    expect(fileName).toBe('Build-chrunkated.zip');
    expect(summary.fileName).toBe('Build-chrunkated.zip');
    expect(summary.chunksDeleted).toBe(7 + 135);
    expect(summary.filesCompacted).toBe(1);
    expect(summary.filesRemoved).toBe(3);
    expect(summary.filesWritten).toBe(5);
    expect(summary.reclaimedBytes).toBeGreaterThan(rNeg1Buf.byteLength + entBuf.byteLength);
    expect(summary.archiveBytes).toBe(file.size);
    expect(progressUpdates[progressUpdates.length - 1]).toEqual({ completed: 7, total: 7 });

    const unzipped = unzipSync(new Uint8Array(await file.arrayBuffer()));
    expect(Object.keys(unzipped).sort()).toEqual([
      'Build-chrunkated/data/minecraft/extra.dat',
      'Build-chrunkated/dimensions/minecraft/overworld/poi/r.1.-1.mca',
      'Build-chrunkated/dimensions/minecraft/overworld/region/c.0.0.mcc',
      'Build-chrunkated/dimensions/minecraft/overworld/region/r.-2.-2.mca',
      'Build-chrunkated/level.dat',
    ]);

    expect(unzipped['Build-chrunkated/level.dat']).toEqual(new Uint8Array(levelBuf));
    expect(unzipped['Build-chrunkated/data/minecraft/extra.dat']).toEqual(extraBytes);
    expect(unzipped['Build-chrunkated/dimensions/minecraft/overworld/poi/r.1.-1.mca']).toEqual(
      new Uint8Array(poiBuf),
    );
    expect(unzipped['Build-chrunkated/dimensions/minecraft/overworld/region/c.0.0.mcc']).toEqual(
      keptMccBytes,
    );

    const compactedBytes =
      unzipped['Build-chrunkated/dimensions/minecraft/overworld/region/r.-2.-2.mca']!;
    expect(compactedBytes.byteLength).toBeLessThan(rNeg2Buf.byteLength);
    const compactedMeta = new ChunkMetaView(
      await pool.scanRegionMeta(new Uint8Array(compactedBytes).buffer),
    );
    let keptChunks = 0;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (!compactedMeta.exists(slot)) {
        continue;
      }
      keptChunks += 1;
      expect(compactedMeta.dataVersion(slot)).toBe(DV_26_4_1);
    }
    expect(keptChunks).toBe(337);
  });
});
