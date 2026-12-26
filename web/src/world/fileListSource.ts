import {
  type DimensionListing,
  type ExportFileEntry,
  type RegionBounds,
  type RegionCoord,
  type RegionKey,
  type WorldSource,
  regionKey,
} from './types';

const LEVEL_FILENAME = 'level.dat';
const DIMENSIONS_PREFIX = 'dimensions/';
const REGION_PATH_PATTERN = /^dimensions\/([^/]+)\/([^/]+)\/region\/r\.(-?\d+)\.(-?\d+)\.mca$/;

const DIMENSION_ORDER: readonly string[] = [
  'minecraft:overworld',
  'minecraft:the_nether',
  'minecraft:the_end',
];

export interface RelativeFileLike {
  readonly webkitRelativePath: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface IndexedDimension {
  readonly id: string;
  readonly namespace: string;
  readonly name: string;
  readonly regions: Map<RegionKey, RegionCoord>;
  minRx: number;
  maxRx: number;
  minRz: number;
  maxRz: number;
}

export class FileListWorldSource implements WorldSource {
  private readonly levelFile: RelativeFileLike | null;
  private readonly hasDimensionsDir: boolean;
  private readonly dimensions: DimensionListing[];
  private readonly regionFiles = new Map<string, RelativeFileLike>();
  private readonly exportFiles: ExportFileEntry[] = [];

  constructor(files: Iterable<RelativeFileLike>) {
    let levelFile: RelativeFileLike | null = null;
    let hasDimensionsDir = false;
    const dimMap = new Map<string, IndexedDimension>();

    for (const file of files) {
      const relPath = stripRootSegment(file.webkitRelativePath);
      if (relPath && file instanceof Blob) {
        this.exportFiles.push({ relativePath: relPath, file });
      }
      if (relPath === LEVEL_FILENAME) {
        levelFile = file;
        continue;
      }
      if (!relPath.startsWith(DIMENSIONS_PREFIX)) {
        continue;
      }
      hasDimensionsDir = true;
      this.indexRegionFile(relPath, file, dimMap);
    }

    this.levelFile = levelFile;
    this.hasDimensionsDir = hasDimensionsDir;
    this.dimensions = Array.from(dimMap.values(), toDimensionListing).sort(compareDimensions);
  }

  async readLevelDat(): Promise<ArrayBuffer> {
    if (!this.levelFile) {
      throw new Error('Missing level.dat — select a Minecraft world folder, not saves/');
    }
    return this.levelFile.arrayBuffer();
  }

  async listDimensions(): Promise<DimensionListing[]> {
    if (!this.hasDimensionsDir) {
      throw new Error('Missing dimensions/ — Chrunkate requires Minecraft Java 26.x+');
    }
    return this.dimensions;
  }

  async readRegion(dimensionId: string, rx: number, rz: number): Promise<ArrayBuffer> {
    const mapKey = regionFileKey(dimensionId, rx, rz);
    const file = this.regionFiles.get(mapKey);
    if (!file) {
      throw new Error(`Region not found in index: ${mapKey}`);
    }
    return file.arrayBuffer();
  }

  listExportFiles(): readonly ExportFileEntry[] {
    return this.exportFiles;
  }

  private indexRegionFile(
    relPath: string,
    file: RelativeFileLike,
    dimMap: Map<string, IndexedDimension>,
  ): void {
    const match = REGION_PATH_PATTERN.exec(relPath);
    if (!match) {
      return;
    }
    const namespace = match[1]!;
    const name = match[2]!;
    const rx = Number.parseInt(match[3]!, 10);
    const rz = Number.parseInt(match[4]!, 10);
    const id = `${namespace}:${name}`;

    let dim = dimMap.get(id);
    if (!dim) {
      dim = {
        id,
        namespace,
        name,
        regions: new Map(),
        minRx: Infinity,
        maxRx: -Infinity,
        minRz: Infinity,
        maxRz: -Infinity,
      };
      dimMap.set(id, dim);
    }

    dim.regions.set(regionKey(rx, rz), { rx, rz });
    this.regionFiles.set(regionFileKey(id, rx, rz), file);
    if (rx < dim.minRx) dim.minRx = rx;
    if (rx > dim.maxRx) dim.maxRx = rx;
    if (rz < dim.minRz) dim.minRz = rz;
    if (rz > dim.maxRz) dim.maxRz = rz;
  }
}

function stripRootSegment(webkitRelativePath: string): string {
  const normalized = webkitRelativePath.replace(/\\/g, '/');
  const slashIdx = normalized.indexOf('/');
  return slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
}

function toDimensionListing(dim: IndexedDimension): DimensionListing {
  const bounds: RegionBounds = {
    minRx: dim.minRx,
    maxRx: dim.maxRx,
    minRz: dim.minRz,
    maxRz: dim.maxRz,
  };
  return {
    id: dim.id,
    namespace: dim.namespace,
    name: dim.name,
    regions: dim.regions,
    bounds,
  };
}

function regionFileKey(dimensionId: string, rx: number, rz: number): string {
  return `${dimensionId}:${regionKey(rx, rz)}`;
}

function compareDimensions(a: DimensionListing, b: DimensionListing): number {
  const rankA = DIMENSION_ORDER.indexOf(a.id);
  const rankB = DIMENSION_ORDER.indexOf(b.id);
  if (rankA !== -1 && rankB !== -1) return rankA - rankB;
  if (rankA !== -1) return -1;
  if (rankB !== -1) return 1;
  return a.id.localeCompare(b.id);
}
