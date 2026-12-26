import initWasm, {
  parseLevelDat,
  renderRegion,
  scanRegionMeta,
} from '../wasm/pkg/chrunkate_wasm';
import wasmUrl from '../wasm/pkg/chrunkate_wasm_bg.wasm?url';
import { LOD_TILE_SIZE, type LevelInfo, REGION_BLOCKS } from '../world/types';
import type { WorkerRequest, WorkerResponse } from './protocol';

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
let wasmReady: Promise<void> | null = null;

function ensureWasmReady(): Promise<void> {
  if (!wasmReady) {
    wasmReady = initWasm({ module_or_path: wasmUrl }).then(() => undefined);
  }
  return wasmReady;
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  void handleRequest(event.data);
};

async function handleRequest(request: WorkerRequest): Promise<void> {
  try {
    await ensureWasmReady();
    switch (request.kind) {
      case 'parseLevel':
        postLevelInfo(request.id, request.bytes);
        return;
      case 'renderRegion':
        await postRenderedRegion(request.id, request.bytes, request.wantFull);
        return;
      case 'scanRegionMeta':
        postScannedRegionMeta(request.id, request.bytes);
        return;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const response: WorkerResponse = { kind: 'error', id: request.id, message };
    workerScope.postMessage(response);
  }
}

function postLevelInfo(id: number, bytes: ArrayBuffer): void {
  const parsed = parseLevelDat(new Uint8Array(bytes));
  try {
    const info: LevelInfo = {
      levelName: parsed.levelName,
      dataVersion: parsed.dataVersion,
      versionName: parsed.versionName,
      spawnX: parsed.spawnX,
      spawnY: parsed.spawnY,
      spawnZ: parsed.spawnZ,
      spawnDimension: parsed.spawnDimension,
      versionHistory: Array.from(parsed.versionHistory),
      lastPlayed: parsed.lastPlayed ?? null,
    };
    const response: WorkerResponse = { kind: 'parseLevelOk', id, info };
    workerScope.postMessage(response);
  } finally {
    parsed.free();
  }
}

async function postRenderedRegion(
  id: number,
  bytes: ArrayBuffer,
  wantFull: boolean,
): Promise<void> {
  const tile = renderRegion(new Uint8Array(bytes));
  let pixels: Uint8Array;
  let metaBytes: Uint8Array;
  try {
    pixels = tile.takePixels();
    metaBytes = tile.takeMetaBuffer();
  } finally {
    tile.free();
  }

  const pixelBuffer = toOwnedArrayBuffer(pixels);
  const metaBuffer = toOwnedArrayBuffer(metaBytes);
  const imageData = new ImageData(new Uint8ClampedArray(pixelBuffer), REGION_BLOCKS, REGION_BLOCKS);
  const lodBitmap = await createImageBitmap(imageData, {
    resizeWidth: LOD_TILE_SIZE,
    resizeHeight: LOD_TILE_SIZE,
    resizeQuality: 'medium',
  });
  const fullBitmap = wantFull ? await createImageBitmap(imageData) : null;

  const transfer: Transferable[] = fullBitmap
    ? [lodBitmap, fullBitmap, metaBuffer]
    : [lodBitmap, metaBuffer];
  const response: WorkerResponse = {
    kind: 'renderRegionOk',
    id,
    lodBitmap,
    fullBitmap,
    metaBuffer,
  };
  workerScope.postMessage(response, transfer);
}

function postScannedRegionMeta(id: number, bytes: ArrayBuffer): void {
  const metaBytes = scanRegionMeta(new Uint8Array(bytes));
  const metaBuffer = toOwnedArrayBuffer(metaBytes);
  const response: WorkerResponse = { kind: 'scanRegionMetaOk', id, metaBuffer };
  workerScope.postMessage(response, [metaBuffer]);
}

function toOwnedArrayBuffer(view: Uint8Array): ArrayBuffer {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view.buffer;
  }
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}
