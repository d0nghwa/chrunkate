import {
  type DimensionListing,
  type RegionBounds,
  type RegionCoord,
  type RegionKey,
  type WorldSource,
  regionKey,
} from './types';

const INDEX_URL = '/__world/index.json';
const LEVEL_URL = '/__world/level.dat';
const REGION_BASE_URL = '/__world/region';

interface RawDimensionRecord {
  id: string;
  namespace: string;
  name: string;
  regions: [number, number][];
  bounds: RegionBounds;
}

interface RawIndexPayload {
  dimensions: RawDimensionRecord[];
}

export class DevServerWorldSource implements WorldSource {
  private readonly dimensions = new Map<string, { namespace: string; name: string }>();

  async readLevelDat(): Promise<ArrayBuffer> {
    return fetchBinary(LEVEL_URL);
  }

  async listDimensions(): Promise<DimensionListing[]> {
    const response = await fetch(INDEX_URL);
    if (!response.ok) {
      throw new Error(await extractErrorMessage(response, INDEX_URL));
    }
    const payload = (await response.json()) as RawIndexPayload;
    this.dimensions.clear();

    return payload.dimensions.map((raw) => {
      this.dimensions.set(raw.id, { namespace: raw.namespace, name: raw.name });
      const regions = new Map<RegionKey, RegionCoord>();
      for (const [rx, rz] of raw.regions) {
        regions.set(regionKey(rx, rz), { rx, rz });
      }
      return {
        id: raw.id,
        namespace: raw.namespace,
        name: raw.name,
        regions,
        bounds: raw.bounds,
      };
    });
  }

  async readRegion(dimensionId: string, rx: number, rz: number): Promise<ArrayBuffer> {
    const dim = this.dimensions.get(dimensionId);
    if (!dim) {
      throw new Error(`Unknown dimension: ${dimensionId}`);
    }
    const url = `${REGION_BASE_URL}/${encodeURIComponent(dim.namespace)}/${encodeURIComponent(dim.name)}/${rx}/${rz}`;
    return fetchBinary(url);
  }
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, url));
  }
  return response.arrayBuffer();
}

async function extractErrorMessage(response: Response, url: string): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) {
      return body.error;
    }
  } catch {
    // Non-JSON error body; fall through to status message.
  }
  return `Failed to fetch ${url}: HTTP ${response.status}`;
}
