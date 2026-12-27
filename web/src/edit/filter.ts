import type { ChunkMetaView } from '../world/chunkMeta';
import { REGION_CHUNKS, type RegionKey } from '../world/types';
import {
  MASK_BYTES,
  type MaskCombineMode,
  type SelectionStore,
  setMaskBit,
} from './selectionStore';

const TICKS_PER_SECOND = 20;
const BYTES_PER_KIB = 1024;

export type CompareOp = '<' | '<=' | '=' | '>' | '>=';
export type FilterStatus = 'any' | 'full' | 'partial';

export interface NumericClause {
  readonly enabled: boolean;
  readonly op: CompareOp;
  readonly value: number;
}

export interface FilterCriteria {
  readonly inhabited: NumericClause;
  readonly dataVersion: NumericClause;
  readonly byteSize: NumericClause;
  readonly lastUpdate: NumericClause;
  readonly status: FilterStatus;
}

export interface FilterApplyResult {
  readonly matchedChunks: number;
  readonly changed: boolean;
}

export function createDefaultFilterCriteria(): FilterCriteria {
  return {
    inhabited: { enabled: true, op: '<', value: 60 },
    dataVersion: { enabled: false, op: '<', value: 5141 },
    byteSize: { enabled: false, op: '<', value: 16 },
    lastUpdate: { enabled: false, op: '<', value: 0 },
    status: 'any',
  };
}

export function createEmptyFilterCriteria(): FilterCriteria {
  return {
    inhabited: { enabled: false, op: '<', value: 60 },
    dataVersion: { enabled: false, op: '<', value: 5141 },
    byteSize: { enabled: false, op: '<', value: 16 },
    lastUpdate: { enabled: false, op: '<', value: 0 },
    status: 'any',
  };
}

export function hasActiveFilter(criteria: FilterCriteria): boolean {
  return (
    criteria.inhabited.enabled ||
    criteria.dataVersion.enabled ||
    criteria.byteSize.enabled ||
    criteria.lastUpdate.enabled ||
    criteria.status !== 'any'
  );
}

export function evaluateRegionFilter(
  meta: ChunkMetaView,
  criteria: FilterCriteria,
): { mask: Uint8Array | null; count: number } {
  if (!hasActiveFilter(criteria)) {
    return { mask: null, count: 0 };
  }
  const mask = new Uint8Array(MASK_BYTES);
  let count = 0;

  for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
    if (!meta.exists(slot) || !matchesChunk(meta, slot, criteria)) {
      continue;
    }
    setMaskBit(mask, slot, true);
    count += 1;
  }
  return { mask: count > 0 ? mask : null, count };
}

export function applyFilterToDimension(
  store: SelectionStore,
  dimensionId: string,
  metas: ReadonlyMap<RegionKey, ChunkMetaView>,
  criteria: FilterCriteria,
  mode: MaskCombineMode,
): FilterApplyResult {
  if (!hasActiveFilter(criteria)) {
    return { matchedChunks: 0, changed: false };
  }
  const matched = new Map<RegionKey, Uint8Array>();
  let matchedChunks = 0;
  for (const [key, meta] of metas) {
    const { mask, count } = evaluateRegionFilter(meta, criteria);
    if (mask) {
      matched.set(key, mask);
      matchedChunks += count;
    }
  }
  const changed = store.applyRegionMasks(dimensionId, matched, mode);
  return { matchedChunks, changed };
}

function matchesChunk(meta: ChunkMetaView, slot: number, criteria: FilterCriteria): boolean {
  if (criteria.status === 'full' && !meta.isFullStatus(slot)) {
    return false;
  }
  if (criteria.status === 'partial' && meta.isFullStatus(slot)) {
    return false;
  }
  if (
    criteria.inhabited.enabled &&
    !compare(meta.inhabited(slot), criteria.inhabited.op, criteria.inhabited.value * TICKS_PER_SECOND)
  ) {
    return false;
  }
  if (
    criteria.dataVersion.enabled &&
    !compare(meta.dataVersion(slot), criteria.dataVersion.op, criteria.dataVersion.value)
  ) {
    return false;
  }
  if (
    criteria.byteSize.enabled &&
    !compare(meta.byteSize(slot), criteria.byteSize.op, criteria.byteSize.value * BYTES_PER_KIB)
  ) {
    return false;
  }
  if (
    criteria.lastUpdate.enabled &&
    !compare(meta.lastUpdate(slot), criteria.lastUpdate.op, criteria.lastUpdate.value)
  ) {
    return false;
  }
  return true;
}

function compare(actual: number, op: CompareOp, target: number): boolean {
  switch (op) {
    case '<':
      return actual < target;
    case '<=':
      return actual <= target;
    case '=':
      return actual === target;
    case '>':
      return actual > target;
    case '>=':
      return actual >= target;
  }
}
