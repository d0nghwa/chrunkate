export const CHUNK_WIDTH = 16;
export const REGION_CHUNKS_SIDE = 32;
export const REGION_CHUNKS = REGION_CHUNKS_SIDE * REGION_CHUNKS_SIDE;
export const REGION_BLOCKS = REGION_CHUNKS_SIDE * CHUNK_WIDTH;
export const LOD_TILE_SIZE = 64;

export type RegionKey = string;

export interface RegionCoord {
  readonly rx: number;
  readonly rz: number;
}

export interface RegionBounds {
  readonly minRx: number;
  readonly maxRx: number;
  readonly minRz: number;
  readonly maxRz: number;
}

export interface DimensionListing {
  readonly id: string;
  readonly namespace: string;
  readonly name: string;
  readonly regions: ReadonlyMap<RegionKey, RegionCoord>;
  readonly bounds: RegionBounds;
}

export interface LevelInfo {
  readonly levelName: string;
  readonly dataVersion: number;
  readonly versionName: string;
  readonly spawnX: number;
  readonly spawnY: number;
  readonly spawnZ: number;
  readonly spawnDimension: string;
  readonly versionHistory: readonly number[];
  readonly lastPlayed: number | null;
}

export interface ExportFileEntry {
  readonly relativePath: string;
  readonly file: Blob;
}

export interface WorldSource {
  readLevelDat(): Promise<ArrayBuffer>;
  listDimensions(): Promise<DimensionListing[]>;
  readRegion(dimensionId: string, rx: number, rz: number): Promise<ArrayBuffer>;
  listExportFiles(): readonly ExportFileEntry[];
}

export function regionKey(rx: number, rz: number): RegionKey {
  return `${rx},${rz}`;
}
