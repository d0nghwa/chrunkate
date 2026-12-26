import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';

const WORLD_PREFIX = '/__world/';
const INDEX_ROUTE = '/__world/index.json';
const LEVEL_ROUTE = '/__world/level.dat';
const REGION_ROUTE_PATTERN = /^\/__world\/region\/([a-z0-9_.-]+)\/([a-z0-9_.-]+)\/(-?\d+)\/(-?\d+)$/;
const REGION_FILE_PATTERN = /^r\.(-?\d+)\.(-?\d+)\.mca$/;
const DIMENSIONS_DIR = 'dimensions';
const REGION_SUBDIR = 'region';
const LEVEL_FILENAME = 'level.dat';

const DIMENSION_ORDER: readonly string[] = [
  'minecraft:overworld',
  'minecraft:the_nether',
  'minecraft:the_end',
];

interface RegionBounds {
  minRx: number;
  maxRx: number;
  minRz: number;
  maxRz: number;
}

interface DimensionRecord {
  id: string;
  namespace: string;
  name: string;
  regions: [number, number][];
  bounds: RegionBounds;
}

export function devWorldPlugin(worldDir: string | undefined): Plugin {
  return {
    name: 'chrunkate-dev-world',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(WORLD_PREFIX)) {
          next();
          return;
        }
        handleWorldRequest(req, res, worldDir).catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          sendJson(res, 500, { error: message });
        });
      });
    },
  };
}

async function handleWorldRequest(
  req: IncomingMessage,
  res: ServerResponse,
  worldDir: string | undefined,
): Promise<void> {
  if (!worldDir) {
    sendJson(res, 500, {
      error: 'CHRUNKATE_WORLD_DIR is not set in web/.env.local or environment',
    });
    return;
  }

  const pathname = new URL(req.url ?? '', 'http://localhost').pathname;
  if (pathname === INDEX_ROUTE) {
    const dimensions = await scanDimensions(worldDir);
    sendJson(res, 200, { dimensions });
    return;
  }

  if (pathname === LEVEL_ROUTE) {
    await sendBinaryFile(res, path.join(worldDir, LEVEL_FILENAME));
    return;
  }

  const match = REGION_ROUTE_PATTERN.exec(pathname);
  if (!match) {
    sendJson(res, 404, { error: `Unknown world endpoint: ${pathname}` });
    return;
  }

  const [, namespace, name, rx, rz] = match;
  const regionPath = path.join(
    worldDir,
    DIMENSIONS_DIR,
    namespace!,
    name!,
    REGION_SUBDIR,
    `r.${rx!}.${rz!}.mca`,
  );
  await sendBinaryFile(res, regionPath);
}

async function scanDimensions(worldDir: string): Promise<DimensionRecord[]> {
  const dimsRoot = path.join(worldDir, DIMENSIONS_DIR);
  const namespaces = await readDirNames(dimsRoot, 'World is missing dimensions/ (MC 26.x+ required)');
  const records: DimensionRecord[] = [];

  for (const namespace of namespaces) {
    const nsPath = path.join(dimsRoot, namespace);
    const dimNames = await readSubdirNames(nsPath);
    for (const name of dimNames) {
      const record = await scanDimensionRegions(nsPath, namespace, name);
      if (record) {
        records.push(record);
      }
    }
  }

  records.sort(compareDimensions);
  return records;
}

async function scanDimensionRegions(
  nsPath: string,
  namespace: string,
  name: string,
): Promise<DimensionRecord | null> {
  const regionDir = path.join(nsPath, name, REGION_SUBDIR);
  let entries: string[];
  try {
    entries = await fs.readdir(regionDir);
  } catch (err: unknown) {
    if (isNotFoundError(err)) {
      return null;
    }
    throw err;
  }

  const regions: [number, number][] = [];
  for (const filename of entries) {
    const match = REGION_FILE_PATTERN.exec(filename);
    if (!match) {
      continue;
    }
    regions.push([Number.parseInt(match[1]!, 10), Number.parseInt(match[2]!, 10)]);
  }

  if (regions.length === 0) {
    return null;
  }

  return {
    id: `${namespace}:${name}`,
    namespace,
    name,
    regions,
    bounds: computeBounds(regions),
  };
}

function computeBounds(regions: readonly [number, number][]): RegionBounds {
  let minRx = Infinity;
  let maxRx = -Infinity;
  let minRz = Infinity;
  let maxRz = -Infinity;
  for (const [rx, rz] of regions) {
    if (rx < minRx) minRx = rx;
    if (rx > maxRx) maxRx = rx;
    if (rz < minRz) minRz = rz;
    if (rz > maxRz) maxRz = rz;
  }
  return { minRx, maxRx, minRz, maxRz };
}

function compareDimensions(a: DimensionRecord, b: DimensionRecord): number {
  const rankA = DIMENSION_ORDER.indexOf(a.id);
  const rankB = DIMENSION_ORDER.indexOf(b.id);
  if (rankA !== -1 && rankB !== -1) return rankA - rankB;
  if (rankA !== -1) return -1;
  if (rankB !== -1) return 1;
  return a.id.localeCompare(b.id);
}

async function readDirNames(dirPath: string, missingMessage: string): Promise<string[]> {
  try {
    return await readSubdirNames(dirPath);
  } catch (err: unknown) {
    if (isNotFoundError(err)) {
      throw new Error(`${missingMessage}: ${dirPath}`);
    }
    throw err;
  }
}

async function readSubdirNames(dirPath: string): Promise<string[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function sendBinaryFile(res: ServerResponse, filePath: string): Promise<void> {
  try {
    const data = await fs.readFile(filePath);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(data.byteLength));
    res.end(data);
  } catch (err: unknown) {
    if (isNotFoundError(err)) {
      sendJson(res, 404, { error: `File not found: ${path.basename(filePath)}` });
      return;
    }
    throw err;
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

function isNotFoundError(err: unknown): boolean {
  return err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT';
}
