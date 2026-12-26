import entitiesNeg2Neg1Url from '../../../core/tests/fixtures/entities_r.-2.-1.mca?url';
import levelDatUrl from '../../../core/tests/fixtures/level.dat?url';
import poiPos1Neg1Url from '../../../core/tests/fixtures/poi_r.1.-1.mca?url';
import regionNeg1Pos1Url from '../../../core/tests/fixtures/region_r.-1.1.mca?url';
import regionNeg2Neg2Url from '../../../core/tests/fixtures/region_r.-2.-2.mca?url';
import {
  type DimensionListing,
  type ExportFileEntry,
  type RegionCoord,
  type RegionKey,
  type WorldSource,
  regionKey,
} from '../../src/world/types';

export const FIXTURE_LEVEL_URL = levelDatUrl;
export const FIXTURE_REGION_NEG2_NEG2_URL = regionNeg2Neg2Url;
export const FIXTURE_REGION_NEG1_POS1_URL = regionNeg1Pos1Url;
export const FIXTURE_ENTITIES_NEG2_NEG1_URL = entitiesNeg2Neg1Url;
export const FIXTURE_POI_POS1_NEG1_URL = poiPos1Neg1Url;

export async function fetchFixtureBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch fixture ${url}: HTTP ${response.status}`);
  }
  return response.arrayBuffer();
}

export class MemoryWorldSource implements WorldSource {
  private readonly levelBytes: Uint8Array;
  private readonly dimensions: DimensionListing[];
  private readonly regionData: ReadonlyMap<string, Uint8Array>;
  private readonly readCounts = new Map<string, number>();

  constructor(
    levelBytes: Uint8Array,
    dimensions: DimensionListing[],
    regionData: ReadonlyMap<string, Uint8Array>,
  ) {
    this.levelBytes = levelBytes;
    this.dimensions = dimensions;
    this.regionData = regionData;
  }

  readCount(dimensionId: string, rx: number, rz: number): number {
    return this.readCounts.get(`${dimensionId}:${regionKey(rx, rz)}`) ?? 0;
  }

  async readLevelDat(): Promise<ArrayBuffer> {
    return copyBytes(this.levelBytes);
  }

  async listDimensions(): Promise<DimensionListing[]> {
    return this.dimensions;
  }

  async readRegion(dimensionId: string, rx: number, rz: number): Promise<ArrayBuffer> {
    const mapKey = `${dimensionId}:${regionKey(rx, rz)}`;
    this.readCounts.set(mapKey, (this.readCounts.get(mapKey) ?? 0) + 1);
    const bytes = this.regionData.get(mapKey);
    if (!bytes) {
      throw new Error(`Missing region ${mapKey}`);
    }
    return copyBytes(bytes);
  }

  listExportFiles(): readonly ExportFileEntry[] {
    const entries: ExportFileEntry[] = [
      { relativePath: 'level.dat', file: new Blob([copyBytes(this.levelBytes)]) },
    ];
    for (const dim of this.dimensions) {
      for (const coord of dim.regions.values()) {
        const bytes = this.regionData.get(`${dim.id}:${regionKey(coord.rx, coord.rz)}`);
        if (bytes) {
          entries.push({
            relativePath: `dimensions/${dim.namespace}/${dim.name}/region/r.${coord.rx}.${coord.rz}.mca`,
            file: new Blob([copyBytes(bytes)]),
          });
        }
      }
    }
    return entries;
  }
}

export function createDimensionListing(
  id: string,
  coords: readonly RegionCoord[],
): DimensionListing {
  const [namespace, name] = id.split(':');
  const regions = new Map<RegionKey, RegionCoord>();
  let minRx = Infinity;
  let maxRx = -Infinity;
  let minRz = Infinity;
  let maxRz = -Infinity;

  for (const coord of coords) {
    regions.set(regionKey(coord.rx, coord.rz), coord);
    if (coord.rx < minRx) minRx = coord.rx;
    if (coord.rx > maxRx) maxRx = coord.rx;
    if (coord.rz < minRz) minRz = coord.rz;
    if (coord.rz > maxRz) maxRz = coord.rz;
  }

  return {
    id,
    namespace: namespace ?? 'minecraft',
    name: name ?? id,
    regions,
    bounds: { minRx, maxRx, minRz, maxRz },
  };
}

function copyBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
