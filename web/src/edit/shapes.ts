import { chunkSlot } from '../world/chunkMeta';
import { REGION_CHUNKS_SIDE, type RegionKey, regionKey } from '../world/types';

export interface ChunkCoord {
  readonly cx: number;
  readonly cz: number;
}

export interface ChunkRegionSlot {
  readonly rx: number;
  readonly rz: number;
  readonly key: RegionKey;
  readonly slot: number;
}

export function chunkToRegionSlot(cx: number, cz: number): ChunkRegionSlot {
  const rx = Math.floor(cx / REGION_CHUNKS_SIDE);
  const rz = Math.floor(cz / REGION_CHUNKS_SIDE);
  const localCx = modPositive(cx, REGION_CHUNKS_SIDE);
  const localCz = modPositive(cz, REGION_CHUNKS_SIDE);
  return {
    rx,
    rz,
    key: regionKey(rx, rz),
    slot: chunkSlot(localCx, localCz),
  };
}

export function rectChunks(a: ChunkCoord, b: ChunkCoord): ChunkCoord[] {
  const minCx = Math.min(a.cx, b.cx);
  const maxCx = Math.max(a.cx, b.cx);
  const minCz = Math.min(a.cz, b.cz);
  const maxCz = Math.max(a.cz, b.cz);
  const out: ChunkCoord[] = [];
  for (let cz = minCz; cz <= maxCz; cz += 1) {
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      out.push({ cx, cz });
    }
  }
  return out;
}

export function circleChunks(center: ChunkCoord, edge: ChunkCoord): ChunkCoord[] {
  const dx = edge.cx - center.cx;
  const dz = edge.cz - center.cz;
  const radiusSq = dx * dx + dz * dz;
  const bound = Math.floor(Math.sqrt(radiusSq));
  const out: ChunkCoord[] = [];
  for (let oz = -bound; oz <= bound; oz += 1) {
    for (let ox = -bound; ox <= bound; ox += 1) {
      if (ox * ox + oz * oz <= radiusSq) {
        out.push({ cx: center.cx + ox, cz: center.cz + oz });
      }
    }
  }
  return out;
}

export function brushStampChunks(center: ChunkCoord, radiusChunks: number): ChunkCoord[] {
  if (!Number.isInteger(radiusChunks) || radiusChunks < 1) {
    throw new RangeError(`Brush radius must be an integer >= 1, got ${radiusChunks}`);
  }
  if (radiusChunks === 1) {
    return [center];
  }
  const effectiveRadius = radiusChunks - 0.5;
  const radiusSq = effectiveRadius * effectiveRadius;
  const bound = radiusChunks - 1;
  const out: ChunkCoord[] = [];
  for (let oz = -bound; oz <= bound; oz += 1) {
    for (let ox = -bound; ox <= bound; ox += 1) {
      if (ox * ox + oz * oz <= radiusSq) {
        out.push({ cx: center.cx + ox, cz: center.cz + oz });
      }
    }
  }
  return out;
}

export function lineChunks(from: ChunkCoord, to: ChunkCoord): ChunkCoord[] {
  const out: ChunkCoord[] = [];
  let x = from.cx;
  let z = from.cz;
  const dx = Math.abs(to.cx - from.cx);
  const dz = Math.abs(to.cz - from.cz);
  const stepX = from.cx < to.cx ? 1 : -1;
  const stepZ = from.cz < to.cz ? 1 : -1;
  let err = dx - dz;

  while (true) {
    out.push({ cx: x, cz: z });
    if (x === to.cx && z === to.cz) {
      return out;
    }
    const twiceErr = err * 2;
    if (twiceErr > -dz) {
      err -= dz;
      x += stepX;
    }
    if (twiceErr < dx) {
      err += dx;
      z += stepZ;
    }
  }
}

function modPositive(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
