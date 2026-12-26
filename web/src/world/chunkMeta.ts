import { REGION_CHUNKS, REGION_CHUNKS_SIDE } from './types';

const U32_BYTES = 4;
const SECTION_U32_BYTES = REGION_CHUNKS * U32_BYTES;

export const OFFSET_DATA_VERSION = 0;
export const OFFSET_INHABITED_TICKS = SECTION_U32_BYTES;
export const OFFSET_LAST_UPDATE = SECTION_U32_BYTES * 2;
export const OFFSET_BYTE_SIZE = SECTION_U32_BYTES * 3;
export const OFFSET_FLAGS = SECTION_U32_BYTES * 4;
export const META_BUFFER_BYTES = OFFSET_FLAGS + REGION_CHUNKS;

export const FLAG_EXISTS = 1 << 0;
export const FLAG_EXTERNAL_MCC = 1 << 1;
export const FLAG_FULL_STATUS = 1 << 2;

export class ChunkMetaView {
  readonly dataVersions: Uint32Array;
  readonly inhabitedTicks: Uint32Array;
  readonly lastUpdates: Uint32Array;
  readonly byteSizes: Uint32Array;
  readonly flags: Uint8Array;

  constructor(buffer: ArrayBuffer) {
    if (buffer.byteLength !== META_BUFFER_BYTES) {
      throw new Error(
        `Invalid chunk meta buffer size: expected ${META_BUFFER_BYTES}, got ${buffer.byteLength}`,
      );
    }
    this.dataVersions = new Uint32Array(buffer, OFFSET_DATA_VERSION, REGION_CHUNKS);
    this.inhabitedTicks = new Uint32Array(buffer, OFFSET_INHABITED_TICKS, REGION_CHUNKS);
    this.lastUpdates = new Uint32Array(buffer, OFFSET_LAST_UPDATE, REGION_CHUNKS);
    this.byteSizes = new Uint32Array(buffer, OFFSET_BYTE_SIZE, REGION_CHUNKS);
    this.flags = new Uint8Array(buffer, OFFSET_FLAGS, REGION_CHUNKS);
  }

  exists(slot: number): boolean {
    assertSlot(slot);
    return ((this.flags[slot] ?? 0) & FLAG_EXISTS) !== 0;
  }

  isExternal(slot: number): boolean {
    assertSlot(slot);
    return ((this.flags[slot] ?? 0) & FLAG_EXTERNAL_MCC) !== 0;
  }

  isFullStatus(slot: number): boolean {
    assertSlot(slot);
    return ((this.flags[slot] ?? 0) & FLAG_FULL_STATUS) !== 0;
  }

  dataVersion(slot: number): number {
    assertSlot(slot);
    return this.dataVersions[slot] ?? 0;
  }

  inhabited(slot: number): number {
    assertSlot(slot);
    return this.inhabitedTicks[slot] ?? 0;
  }

  lastUpdate(slot: number): number {
    assertSlot(slot);
    return this.lastUpdates[slot] ?? 0;
  }

  byteSize(slot: number): number {
    assertSlot(slot);
    return this.byteSizes[slot] ?? 0;
  }
}

export function chunkSlot(localCx: number, localCz: number): number {
  if (
    !Number.isInteger(localCx) ||
    !Number.isInteger(localCz) ||
    localCx < 0 ||
    localCx >= REGION_CHUNKS_SIDE ||
    localCz < 0 ||
    localCz >= REGION_CHUNKS_SIDE
  ) {
    throw new RangeError(`Local chunk coordinates out of range: (${localCx}, ${localCz})`);
  }
  return localCz * REGION_CHUNKS_SIDE + localCx;
}

function assertSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= REGION_CHUNKS) {
    throw new RangeError(`Chunk slot out of range: ${slot}`);
  }
}
