import { describe, expect, it } from 'vitest';
import { SelectionStore } from '../../src/edit/selectionStore';
import {
  ChunkMetaView,
  FLAG_EXISTS,
  META_BUFFER_BYTES,
  OFFSET_FLAGS,
  chunkSlot,
} from '../../src/world/chunkMeta';
import type { RegionKey } from '../../src/world/types';

function makeMeta(existingSlots: readonly number[]): ChunkMetaView {
  const buf = new ArrayBuffer(META_BUFFER_BYTES);
  const flags = new Uint8Array(buf, OFFSET_FLAGS, 1024);
  for (const slot of existingSlots) {
    flags[slot] = FLAG_EXISTS;
  }
  return new ChunkMetaView(buf);
}

describe('SelectionStore', () => {
  it('adds, removes, respects eligibility, and evicts empty region masks', () => {
    const store = new SelectionStore();
    const dim = 'minecraft:overworld';

    const changed = store.applyChunks(
      dim,
      [
        { cx: 0, cz: 0 },
        { cx: 1, cz: 0 },
        { cx: -1, cz: -1 },
      ],
      'add',
      (key) => key === '0,0',
    );
    expect(changed).toBe(true);
    expect(store.selectedCount(dim)).toBe(2);
    expect(store.isSelected(dim, 0, 0)).toBe(true);
    expect(store.isSelected(dim, -1, -1)).toBe(false);
    expect(store.getMask(dim, '-1,-1')).toBeNull();

    expect(store.applyChunks(dim, [{ cx: 0, cz: 0 }, { cx: 1, cz: 0 }], 'remove')).toBe(true);
    expect(store.selectedCount(dim)).toBe(0);
    expect(store.getMask(dim, '0,0')).toBeNull();
  });

  it('coalesces brush batches into one undo entry and supports cancelBatch', () => {
    const store = new SelectionStore();
    const dim = 'minecraft:overworld';

    store.beginBatch(dim);
    store.applyChunks(dim, [{ cx: 0, cz: 0 }], 'add');
    store.applyChunks(dim, [{ cx: 1, cz: 0 }], 'add');
    expect(store.commitBatch()).toBe(true);
    expect(store.selectedCount(dim)).toBe(2);

    expect(store.undo()).toBe(true);
    expect(store.selectedCount(dim)).toBe(0);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);

    expect(store.redo()).toBe(true);
    expect(store.selectedCount(dim)).toBe(2);

    store.beginBatch(dim);
    store.applyChunks(dim, [{ cx: 5, cz: 5 }], 'add');
    expect(store.selectedCount(dim)).toBe(3);
    store.cancelBatch();
    expect(store.selectedCount(dim)).toBe(2);
  });

  it('inverts only existing chunks, clears, and truncates redo on new edits', () => {
    const store = new SelectionStore();
    const dim = 'minecraft:overworld';
    const metas = new Map<RegionKey, ChunkMetaView>([
      ['0,0', makeMeta([chunkSlot(0, 0), chunkSlot(1, 0), chunkSlot(2, 0)])],
    ]);

    store.applyChunks(dim, [{ cx: 0, cz: 0 }], 'add');
    expect(store.invertDimension(dim, metas)).toBe(true);
    expect(store.selectedCount(dim)).toBe(2);
    expect(store.isSelected(dim, 0, 0)).toBe(false);
    expect(store.isSelected(dim, 1, 0)).toBe(true);
    expect(store.isSelected(dim, 2, 0)).toBe(true);
    expect(store.isSelected(dim, 3, 0)).toBe(false);

    expect(store.clearDimension(dim)).toBe(true);
    expect(store.selectedCount(dim)).toBe(0);

    expect(store.undo()).toBe(true);
    expect(store.selectedCount(dim)).toBe(2);
    expect(store.canRedo()).toBe(true);

    store.applyChunks(dim, [{ cx: 0, cz: 0 }], 'add');
    expect(store.canRedo()).toBe(false);
    expect(store.selectedCount(dim)).toBe(3);
  });
});
