import { describe, expect, it } from 'vitest';
import {
  type FilterCriteria,
  applyFilterToDimension,
  createDefaultFilterCriteria,
  hasActiveFilter,
} from '../../src/edit/filter';
import { SelectionStore } from '../../src/edit/selectionStore';
import {
  ChunkMetaView,
  FLAG_EXISTS,
  FLAG_FULL_STATUS,
  META_BUFFER_BYTES,
  OFFSET_BYTE_SIZE,
  OFFSET_DATA_VERSION,
  OFFSET_FLAGS,
  OFFSET_INHABITED_TICKS,
  OFFSET_LAST_UPDATE,
} from '../../src/world/chunkMeta';
import type { RegionKey } from '../../src/world/types';

interface ChunkRow {
  readonly slot: number;
  readonly dv: number;
  readonly inhabitedTicks: number;
  readonly lastUpdate: number;
  readonly byteSize: number;
  readonly full: boolean;
}

function makeRegionMeta(rows: readonly ChunkRow[]): ChunkMetaView {
  const buf = new ArrayBuffer(META_BUFFER_BYTES);
  const dv = new Uint32Array(buf, OFFSET_DATA_VERSION, 1024);
  const inh = new Uint32Array(buf, OFFSET_INHABITED_TICKS, 1024);
  const upd = new Uint32Array(buf, OFFSET_LAST_UPDATE, 1024);
  const size = new Uint32Array(buf, OFFSET_BYTE_SIZE, 1024);
  const flags = new Uint8Array(buf, OFFSET_FLAGS, 1024);
  for (const row of rows) {
    dv[row.slot] = row.dv;
    inh[row.slot] = row.inhabitedTicks;
    upd[row.slot] = row.lastUpdate;
    size[row.slot] = row.byteSize;
    flags[row.slot] = FLAG_EXISTS | (row.full ? FLAG_FULL_STATUS : 0);
  }
  return new ChunkMetaView(buf);
}

function inactiveCriteria(): FilterCriteria {
  return {
    inhabited: { enabled: false, op: '<', value: 0 },
    dataVersion: { enabled: false, op: '<', value: 0 },
    byteSize: { enabled: false, op: '<', value: 0 },
    lastUpdate: { enabled: false, op: '<', value: 0 },
    status: 'any',
  };
}

describe('filter engine', () => {
  const metas = new Map<RegionKey, ChunkMetaView>([
    [
      '0,0',
      makeRegionMeta([
        { slot: 0, dv: 5023, inhabitedTicks: 200, lastUpdate: 1000, byteSize: 8192, full: true },
        { slot: 1, dv: 5141, inhabitedTicks: 2400, lastUpdate: 2000, byteSize: 32768, full: true },
        { slot: 2, dv: 5141, inhabitedTicks: 0, lastUpdate: 1500, byteSize: 4096, full: false },
      ]),
    ],
  ]);

  it('evaluates all criteria and ANDs enabled clauses', () => {
    expect(hasActiveFilter(inactiveCriteria())).toBe(false);
    expect(hasActiveFilter(createDefaultFilterCriteria())).toBe(true);

    const store = new SelectionStore();
    const dim = 'minecraft:overworld';

    const byInhabited = applyFilterToDimension(
      store,
      dim,
      metas,
      { ...inactiveCriteria(), inhabited: { enabled: true, op: '<', value: 60 } },
      'replace',
    );
    expect(byInhabited).toEqual({ matchedChunks: 2, changed: true });
    expect(store.isSelected(dim, 0, 0)).toBe(true);
    expect(store.isSelected(dim, 1, 0)).toBe(false);
    expect(store.isSelected(dim, 2, 0)).toBe(true);

    const combined = applyFilterToDimension(
      store,
      dim,
      metas,
      {
        ...inactiveCriteria(),
        dataVersion: { enabled: true, op: '>=', value: 5141 },
        byteSize: { enabled: true, op: '<=', value: 16 },
        lastUpdate: { enabled: true, op: '>', value: 1200 },
        status: 'partial',
      },
      'replace',
    );
    expect(combined.matchedChunks).toBe(1);
    expect(store.isSelected(dim, 2, 0)).toBe(true);
    expect(store.selectedCount(dim)).toBe(1);
  });

  it('supports add, subtract, and intersect combine modes with undo', () => {
    const store = new SelectionStore();
    const dim = 'minecraft:overworld';
    store.applyChunks(dim, [{ cx: 0, cz: 0 }, { cx: 1, cz: 0 }], 'add');

    applyFilterToDimension(
      store,
      dim,
      metas,
      { ...inactiveCriteria(), status: 'partial' },
      'add',
    );
    expect(store.selectedCount(dim)).toBe(3);

    applyFilterToDimension(
      store,
      dim,
      metas,
      { ...inactiveCriteria(), dataVersion: { enabled: true, op: '<', value: 5141 } },
      'subtract',
    );
    expect(store.selectedCount(dim)).toBe(2);
    expect(store.isSelected(dim, 0, 0)).toBe(false);

    applyFilterToDimension(
      store,
      dim,
      metas,
      { ...inactiveCriteria(), status: 'full' },
      'intersect',
    );
    expect(store.selectedCount(dim)).toBe(1);
    expect(store.isSelected(dim, 1, 0)).toBe(true);

    const exactVersion = applyFilterToDimension(
      store,
      dim,
      metas,
      { ...inactiveCriteria(), dataVersion: { enabled: true, op: '=', value: 5023 } },
      'replace',
    );
    expect(exactVersion).toEqual({ matchedChunks: 1, changed: true });
    expect(store.isSelected(dim, 0, 0)).toBe(true);
    expect(store.isSelected(dim, 1, 0)).toBe(false);

    expect(store.undo()).toBe(true);
    expect(store.selectedCount(dim)).toBe(1);
    expect(store.isSelected(dim, 1, 0)).toBe(true);
  });
});
