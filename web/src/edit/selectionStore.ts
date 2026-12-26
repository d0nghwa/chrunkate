import type { ChunkMetaView } from '../world/chunkMeta';
import { REGION_CHUNKS, type RegionKey } from '../world/types';
import { type ChunkCoord, chunkToRegionSlot } from './shapes';

const BITS_PER_BYTE = 8;
export const MASK_BYTES = REGION_CHUNKS / BITS_PER_BYTE;
export const MAX_HISTORY = 100;

export type SelectMode = 'add' | 'remove';
export type MaskCombineMode = 'replace' | 'add' | 'subtract' | 'intersect';
export type ChunkEligibility = (key: RegionKey, slot: number) => boolean;
export type SelectionListener = () => void;

interface RegionDiff {
  readonly key: RegionKey;
  readonly before: Uint8Array | null;
  readonly after: Uint8Array | null;
}

interface HistoryEntry {
  readonly dimensionId: string;
  readonly diffs: readonly RegionDiff[];
}

interface ActiveBatch {
  readonly dimensionId: string;
  readonly before: Map<RegionKey, Uint8Array | null>;
}

const POPCOUNT_TABLE = buildPopcountTable();

export class SelectionStore {
  private readonly masksByDimension = new Map<string, Map<RegionKey, Uint8Array>>();
  private readonly listeners = new Set<SelectionListener>();
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private activeBatch: ActiveBatch | null = null;

  subscribe(listener: SelectionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  isSelected(dimensionId: string, cx: number, cz: number): boolean {
    const dimMasks = this.masksByDimension.get(dimensionId);
    if (!dimMasks) {
      return false;
    }
    const { key, slot } = chunkToRegionSlot(cx, cz);
    const mask = dimMasks.get(key);
    return mask !== undefined && getMaskBit(mask, slot);
  }

  getMask(dimensionId: string, key: RegionKey): Uint8Array | null {
    return this.masksByDimension.get(dimensionId)?.get(key) ?? null;
  }

  getDimensionMasks(dimensionId: string): ReadonlyMap<RegionKey, Uint8Array> {
    return this.masksByDimension.get(dimensionId) ?? EMPTY_REGION_MAP;
  }

  selectedCount(dimensionId: string): number {
    const dimMasks = this.masksByDimension.get(dimensionId);
    if (!dimMasks) {
      return 0;
    }
    let count = 0;
    for (const mask of dimMasks.values()) {
      count += countMaskBits(mask);
    }
    return count;
  }

  totalSelectedCount(): number {
    let count = 0;
    for (const dimId of this.masksByDimension.keys()) {
      count += this.selectedCount(dimId);
    }
    return count;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  beginBatch(dimensionId: string): void {
    if (this.activeBatch) {
      throw new Error('SelectionStore batch already active');
    }
    this.activeBatch = { dimensionId, before: new Map() };
  }

  commitBatch(): boolean {
    const batch = this.activeBatch;
    if (!batch) {
      return false;
    }
    this.activeBatch = null;
    const dimMasks = this.masksByDimension.get(batch.dimensionId);
    const diffs = buildDiffs(batch.before, dimMasks);
    if (diffs.length === 0) {
      return false;
    }
    this.pushHistory({ dimensionId: batch.dimensionId, diffs });
    this.notify();
    return true;
  }

  cancelBatch(): void {
    const batch = this.activeBatch;
    if (!batch) {
      return;
    }
    this.activeBatch = null;
    const dimMasks = this.ensureDimensionMap(batch.dimensionId);
    for (const [key, before] of batch.before) {
      setOrDeleteMask(dimMasks, key, before ? before.slice() : null);
    }
    this.notify();
  }

  applyChunks(
    dimensionId: string,
    chunks: readonly ChunkCoord[],
    mode: SelectMode,
    isEligible?: ChunkEligibility,
  ): boolean {
    const batch = this.activeBatch;
    const ownsBatch = batch === null;
    if (ownsBatch) {
      this.beginBatch(dimensionId);
    } else if (batch.dimensionId !== dimensionId) {
      throw new Error('Cannot apply chunks to a different dimension inside an active batch');
    }

    const dimMasks = this.ensureDimensionMap(dimensionId);
    const value = mode === 'add';
    let mutated = false;

    for (const chunk of chunks) {
      const { key, slot } = chunkToRegionSlot(chunk.cx, chunk.cz);
      if (isEligible && !isEligible(key, slot)) {
        continue;
      }
      const existing = dimMasks.get(key);
      if (!value && !existing) {
        continue;
      }
      if (existing && getMaskBit(existing, slot) === value) {
        continue;
      }
      this.snapshotBefore(key, existing ?? null);
      const target = existing ?? createAndInsertMask(dimMasks, key);
      setMaskBit(target, slot, value);
      if (!value && isMaskEmpty(target)) {
        dimMasks.delete(key);
      }
      mutated = true;
    }

    if (ownsBatch) {
      return this.commitBatch();
    }
    if (mutated) {
      this.notify();
    }
    return mutated;
  }

  applyRegionMasks(
    dimensionId: string,
    incoming: ReadonlyMap<RegionKey, Uint8Array>,
    mode: MaskCombineMode,
  ): boolean {
    this.beginBatch(dimensionId);
    const dimMasks = this.ensureDimensionMap(dimensionId);
    const touchedKeys = collectKeysForCombine(dimMasks, incoming, mode);

    for (const key of touchedKeys) {
      const current = dimMasks.get(key) ?? null;
      const other = incoming.get(key) ?? null;
      const next = combineMasks(current, other, mode);
      if (masksEqual(current, next)) {
        continue;
      }
      this.snapshotBefore(key, current);
      setOrDeleteMask(dimMasks, key, next);
    }
    return this.commitBatch();
  }

  invertDimension(
    dimensionId: string,
    metas: ReadonlyMap<RegionKey, ChunkMetaView>,
  ): boolean {
    this.beginBatch(dimensionId);
    const dimMasks = this.ensureDimensionMap(dimensionId);
    const allKeys = new Set<RegionKey>([...dimMasks.keys(), ...metas.keys()]);

    for (const key of allKeys) {
      const current = dimMasks.get(key) ?? null;
      const meta = metas.get(key);
      const next = meta ? invertAgainstMeta(current, meta) : null;
      if (masksEqual(current, next)) {
        continue;
      }
      this.snapshotBefore(key, current);
      setOrDeleteMask(dimMasks, key, next);
    }
    return this.commitBatch();
  }

  clearDimension(dimensionId: string): boolean {
    const dimMasks = this.masksByDimension.get(dimensionId);
    if (!dimMasks || dimMasks.size === 0) {
      return false;
    }
    this.beginBatch(dimensionId);
    for (const [key, mask] of Array.from(dimMasks.entries())) {
      this.snapshotBefore(key, mask);
      dimMasks.delete(key);
    }
    return this.commitBatch();
  }

  undo(): boolean {
    if (this.activeBatch) {
      this.cancelBatch();
    }
    const entry = this.undoStack.pop();
    if (!entry) {
      return false;
    }
    const dimMasks = this.ensureDimensionMap(entry.dimensionId);
    for (const diff of entry.diffs) {
      setOrDeleteMask(dimMasks, diff.key, diff.before ? diff.before.slice() : null);
    }
    this.redoStack.push(entry);
    this.notify();
    return true;
  }

  redo(): boolean {
    if (this.activeBatch) {
      this.cancelBatch();
    }
    const entry = this.redoStack.pop();
    if (!entry) {
      return false;
    }
    const dimMasks = this.ensureDimensionMap(entry.dimensionId);
    for (const diff of entry.diffs) {
      setOrDeleteMask(dimMasks, diff.key, diff.after ? diff.after.slice() : null);
    }
    this.undoStack.push(entry);
    this.notify();
    return true;
  }

  reset(): void {
    this.activeBatch = null;
    this.masksByDimension.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.notify();
  }

  private ensureDimensionMap(dimensionId: string): Map<RegionKey, Uint8Array> {
    let dimMasks = this.masksByDimension.get(dimensionId);
    if (!dimMasks) {
      dimMasks = new Map();
      this.masksByDimension.set(dimensionId, dimMasks);
    }
    return dimMasks;
  }

  private snapshotBefore(key: RegionKey, current: Uint8Array | null): void {
    const batch = this.activeBatch;
    if (!batch || batch.before.has(key)) {
      return;
    }
    batch.before.set(key, current ? current.slice() : null);
  }

  private pushHistory(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export function getMaskBit(mask: Uint8Array, slot: number): boolean {
  const byteIndex = slot >> 3;
  const bitMask = 1 << (slot & 7);
  return ((mask[byteIndex] ?? 0) & bitMask) !== 0;
}

export function setMaskBit(mask: Uint8Array, slot: number, value: boolean): void {
  const byteIndex = slot >> 3;
  const bitMask = 1 << (slot & 7);
  if (value) {
    mask[byteIndex] = (mask[byteIndex] ?? 0) | bitMask;
  } else {
    mask[byteIndex] = (mask[byteIndex] ?? 0) & ~bitMask;
  }
}

export function countMaskBits(mask: Uint8Array): number {
  let total = 0;
  for (let i = 0; i < MASK_BYTES; i += 1) {
    total += POPCOUNT_TABLE[mask[i] ?? 0] ?? 0;
  }
  return total;
}

export function isMaskEmpty(mask: Uint8Array): boolean {
  for (let i = 0; i < MASK_BYTES; i += 1) {
    if ((mask[i] ?? 0) !== 0) {
      return false;
    }
  }
  return true;
}

const EMPTY_REGION_MAP: ReadonlyMap<RegionKey, Uint8Array> = new Map();

function createAndInsertMask(map: Map<RegionKey, Uint8Array>, key: RegionKey): Uint8Array {
  const mask = new Uint8Array(MASK_BYTES);
  map.set(key, mask);
  return mask;
}

function setOrDeleteMask(
  map: Map<RegionKey, Uint8Array>,
  key: RegionKey,
  mask: Uint8Array | null,
): void {
  if (!mask || isMaskEmpty(mask)) {
    map.delete(key);
  } else {
    map.set(key, mask);
  }
}

function buildDiffs(
  beforeMap: Map<RegionKey, Uint8Array | null>,
  dimMasks: Map<RegionKey, Uint8Array> | undefined,
): RegionDiff[] {
  const diffs: RegionDiff[] = [];
  for (const [key, before] of beforeMap) {
    const current = dimMasks?.get(key) ?? null;
    if (masksEqual(before, current)) {
      continue;
    }
    diffs.push({ key, before, after: current ? current.slice() : null });
  }
  return diffs;
}

function collectKeysForCombine(
  current: ReadonlyMap<RegionKey, Uint8Array>,
  incoming: ReadonlyMap<RegionKey, Uint8Array>,
  mode: MaskCombineMode,
): Set<RegionKey> {
  switch (mode) {
    case 'replace':
    case 'add':
      return new Set<RegionKey>([...current.keys(), ...incoming.keys()]);
    case 'subtract':
    case 'intersect':
      return new Set<RegionKey>(current.keys());
  }
}

function combineMasks(
  current: Uint8Array | null,
  incoming: Uint8Array | null,
  mode: MaskCombineMode,
): Uint8Array | null {
  const result = new Uint8Array(MASK_BYTES);
  let anySet = false;
  for (let i = 0; i < MASK_BYTES; i += 1) {
    const a = current ? (current[i] ?? 0) : 0;
    const b = incoming ? (incoming[i] ?? 0) : 0;
    const value = combineByte(a, b, mode);
    result[i] = value;
    if (value !== 0) {
      anySet = true;
    }
  }
  return anySet ? result : null;
}

function combineByte(a: number, b: number, mode: MaskCombineMode): number {
  switch (mode) {
    case 'replace':
      return b;
    case 'add':
      return a | b;
    case 'subtract':
      return a & ~b;
    case 'intersect':
      return a & b;
  }
}

function invertAgainstMeta(current: Uint8Array | null, meta: ChunkMetaView): Uint8Array | null {
  const result = new Uint8Array(MASK_BYTES);
  let anySet = false;
  for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
    if (!meta.exists(slot)) {
      continue;
    }
    const selected = current !== null && getMaskBit(current, slot);
    if (!selected) {
      setMaskBit(result, slot, true);
      anySet = true;
    }
  }
  return anySet ? result : null;
}

function masksEqual(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < MASK_BYTES; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function buildPopcountTable(): Uint8Array {
  const table = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    table[i] = (table[i >> 1] ?? 0) + (i & 1);
  }
  return table;
}
