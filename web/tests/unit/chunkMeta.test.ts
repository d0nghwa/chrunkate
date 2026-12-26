import { describe, expect, it } from 'vitest';
import {
  ChunkMetaView,
  FLAG_EXISTS,
  FLAG_EXTERNAL_MCC,
  FLAG_FULL_STATUS,
  META_BUFFER_BYTES,
  OFFSET_BYTE_SIZE,
  OFFSET_DATA_VERSION,
  OFFSET_FLAGS,
  OFFSET_INHABITED_TICKS,
  OFFSET_LAST_UPDATE,
  chunkSlot,
} from '../../src/world/chunkMeta';

describe('ChunkMetaView', () => {
  it('reads packed little-endian SoA fields and bitflags', () => {
    const buffer = new ArrayBuffer(META_BUFFER_BYTES);
    const view = new DataView(buffer);
    const slot = chunkSlot(5, 13);
    expect(slot).toBe(13 * 32 + 5);

    view.setUint32(OFFSET_DATA_VERSION + slot * 4, 5141, true);
    view.setUint32(OFFSET_INHABITED_TICKS + slot * 4, 123456, true);
    view.setUint32(OFFSET_LAST_UPDATE + slot * 4, 1735000000, true);
    view.setUint32(OFFSET_BYTE_SIZE + slot * 4, 8192, true);
    view.setUint8(OFFSET_FLAGS + slot, FLAG_EXISTS | FLAG_FULL_STATUS);

    const extSlot = chunkSlot(0, 0);
    view.setUint8(OFFSET_FLAGS + extSlot, FLAG_EXISTS | FLAG_EXTERNAL_MCC);

    const meta = new ChunkMetaView(buffer);
    expect(meta.exists(slot)).toBe(true);
    expect(meta.isExternal(slot)).toBe(false);
    expect(meta.isFullStatus(slot)).toBe(true);
    expect(meta.dataVersion(slot)).toBe(5141);
    expect(meta.inhabited(slot)).toBe(123456);
    expect(meta.lastUpdate(slot)).toBe(1735000000);
    expect(meta.byteSize(slot)).toBe(8192);

    expect(meta.exists(extSlot)).toBe(true);
    expect(meta.isExternal(extSlot)).toBe(true);
    expect(meta.isFullStatus(extSlot)).toBe(false);
    expect(meta.exists(chunkSlot(31, 31))).toBe(false);
  });

  it('fails fast on wrong buffer size or out-of-range slots', () => {
    expect(() => new ChunkMetaView(new ArrayBuffer(128))).toThrow(/Invalid chunk meta buffer size/);
    const meta = new ChunkMetaView(new ArrayBuffer(META_BUFFER_BYTES));
    expect(() => meta.exists(-1)).toThrow(RangeError);
    expect(() => meta.exists(1024)).toThrow(RangeError);
    expect(() => chunkSlot(32, 0)).toThrow(RangeError);
    expect(() => chunkSlot(0, -1)).toThrow(RangeError);
  });
});
