import { ChunkMetaView } from '../world/chunkMeta';
import type { RegionKey } from '../world/types';

export const DEFAULT_MAX_FULL_TILES = 128;

export interface TileImage {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface CachedRegionTile<TImage extends TileImage = ImageBitmap> {
  lodBitmap: TImage | null;
  fullBitmap: TImage | null;
  meta: ChunkMetaView;
}

export class TileCache<TImage extends TileImage = ImageBitmap> {
  readonly maxFullTiles: number;
  private readonly tiles = new Map<RegionKey, CachedRegionTile<TImage>>();
  private readonly errors = new Map<RegionKey, string>();
  private readonly fullLru = new Set<RegionKey>();

  constructor(maxFullTiles = DEFAULT_MAX_FULL_TILES) {
    if (!Number.isInteger(maxFullTiles) || maxFullTiles < 1) {
      throw new RangeError(`maxFullTiles must be >= 1, got ${maxFullTiles}`);
    }
    this.maxFullTiles = maxFullTiles;
  }

  get(key: RegionKey): CachedRegionTile<TImage> | undefined {
    return this.tiles.get(key);
  }

  getError(key: RegionKey): string | undefined {
    return this.errors.get(key);
  }

  fullCount(): number {
    return this.fullLru.size;
  }

  lodCount(): number {
    let count = 0;
    for (const entry of this.tiles.values()) {
      if (entry.lodBitmap !== null) {
        count += 1;
      }
    }
    return count;
  }

  setMeta(key: RegionKey, metaBuffer: ArrayBuffer): CachedRegionTile<TImage> {
    this.errors.delete(key);
    const meta = new ChunkMetaView(metaBuffer);
    const existing = this.tiles.get(key);
    if (existing) {
      existing.meta = meta;
      return existing;
    }
    const entry: CachedRegionTile<TImage> = { lodBitmap: null, fullBitmap: null, meta };
    this.tiles.set(key, entry);
    return entry;
  }

  setTile(
    key: RegionKey,
    lodBitmap: TImage,
    fullBitmap: TImage | null,
    metaBuffer: ArrayBuffer,
    protectedKeys?: ReadonlySet<RegionKey>,
  ): CachedRegionTile<TImage> {
    this.errors.delete(key);
    const meta = new ChunkMetaView(metaBuffer);
    const existing = this.tiles.get(key);

    if (existing) {
      existing.lodBitmap?.close();
      existing.lodBitmap = lodBitmap;
      existing.meta = meta;
      if (fullBitmap !== null) {
        existing.fullBitmap?.close();
        existing.fullBitmap = fullBitmap;
        this.touchFull(key);
      }
      this.evictFullIfNeeded(protectedKeys);
      return existing;
    }

    const entry: CachedRegionTile<TImage> = { lodBitmap, fullBitmap, meta };
    this.tiles.set(key, entry);
    if (fullBitmap !== null) {
      this.touchFull(key);
      this.evictFullIfNeeded(protectedKeys);
    }
    return entry;
  }

  setError(key: RegionKey, message: string): void {
    this.errors.set(key, message);
  }

  touchFull(key: RegionKey): void {
    const entry = this.tiles.get(key);
    if (!entry || entry.fullBitmap === null) {
      return;
    }
    this.fullLru.delete(key);
    this.fullLru.add(key);
  }

  evictFullIfNeeded(protectedKeys?: ReadonlySet<RegionKey>): number {
    let evicted = 0;
    if (this.fullLru.size <= this.maxFullTiles) {
      return evicted;
    }
    for (const key of this.fullLru) {
      if (this.fullLru.size <= this.maxFullTiles) {
        break;
      }
      if (protectedKeys?.has(key)) {
        continue;
      }
      const entry = this.tiles.get(key);
      if (entry?.fullBitmap) {
        entry.fullBitmap.close();
        entry.fullBitmap = null;
      }
      this.fullLru.delete(key);
      evicted += 1;
    }
    return evicted;
  }

  clearBitmaps(): void {
    for (const entry of this.tiles.values()) {
      entry.lodBitmap?.close();
      entry.lodBitmap = null;
      entry.fullBitmap?.close();
      entry.fullBitmap = null;
    }
    this.errors.clear();
    this.fullLru.clear();
  }

  dispose(): void {
    for (const entry of this.tiles.values()) {
      entry.lodBitmap?.close();
      entry.fullBitmap?.close();
    }
    this.tiles.clear();
    this.errors.clear();
    this.fullLru.clear();
  }
}
