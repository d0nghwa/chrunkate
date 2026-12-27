import type { LevelInfo } from '../world/types';
import type {
  CompactRegionOutcome,
  RegionRenderMode,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

const DEFAULT_CONCURRENCY = 4;
const MAX_WORKERS = 8;

export interface RenderRegionResult {
  readonly lodBitmap: ImageBitmap;
  readonly fullBitmap: ImageBitmap | null;
  readonly metaBuffer: ArrayBuffer;
}

export interface CompactRegionResult {
  readonly outcome: CompactRegionOutcome;
  readonly bytes: ArrayBuffer | null;
  readonly deletedChunks: number;
  readonly reclaimedBytes: number;
}

interface QueuedTask {
  readonly request: WorkerRequest;
  readonly transfer: Transferable[];
  readonly resolve: (response: WorkerResponse) => void;
  readonly reject: (err: Error) => void;
}

interface WorkerSlot {
  readonly worker: Worker;
  activeTask: QueuedTask | null;
}

export class WorkerPool {
  readonly size: number;
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: QueuedTask[] = [];
  private nextRequestId = 1;
  private terminated = false;

  constructor(workerCount = defaultWorkerCount()) {
    if (!Number.isInteger(workerCount) || workerCount < 1) {
      throw new RangeError(`WorkerPool size must be >= 1, got ${workerCount}`);
    }
    this.size = workerCount;
    for (let i = 0; i < workerCount; i += 1) {
      this.slots.push(this.createSlot());
    }
  }

  parseLevel(bytes: ArrayBuffer): Promise<LevelInfo> {
    const request: WorkerRequest = {
      kind: 'parseLevel',
      id: this.nextRequestId++,
      bytes,
    };
    return this.enqueue(request, [bytes]).then((res) => {
      if (res.kind !== 'parseLevelOk') {
        throw new Error(`Unexpected worker response kind: ${res.kind}`);
      }
      return res.info;
    });
  }

  renderRegion(
    bytes: ArrayBuffer,
    wantFull: boolean,
    mode: RegionRenderMode = 'top_down',
  ): Promise<RenderRegionResult> {
    const request: WorkerRequest = {
      kind: 'renderRegion',
      id: this.nextRequestId++,
      bytes,
      wantFull,
      mode,
    };
    return this.enqueue(request, [bytes]).then((res) => {
      if (res.kind !== 'renderRegionOk') {
        throw new Error(`Unexpected worker response kind: ${res.kind}`);
      }
      return {
        lodBitmap: res.lodBitmap,
        fullBitmap: res.fullBitmap,
        metaBuffer: res.metaBuffer,
      };
    });
  }

  scanRegionMeta(bytes: ArrayBuffer): Promise<ArrayBuffer> {
    const request: WorkerRequest = {
      kind: 'scanRegionMeta',
      id: this.nextRequestId++,
      bytes,
    };
    return this.enqueue(request, [bytes]).then((res) => {
      if (res.kind !== 'scanRegionMetaOk') {
        throw new Error(`Unexpected worker response kind: ${res.kind}`);
      }
      return res.metaBuffer;
    });
  }

  compactRegion(bytes: ArrayBuffer, deleteMask: Uint8Array): Promise<CompactRegionResult> {
    const request: WorkerRequest = {
      kind: 'compactRegion',
      id: this.nextRequestId++,
      bytes,
      deleteMask,
    };
    return this.enqueue(request, [bytes]).then((res) => {
      if (res.kind !== 'compactRegionOk') {
        throw new Error(`Unexpected worker response kind: ${res.kind}`);
      }
      return {
        outcome: res.outcome,
        bytes: res.bytes,
        deletedChunks: res.deletedChunks,
        reclaimedBytes: res.reclaimedBytes,
      };
    });
  }

  terminate(): void {
    if (this.terminated) {
      return;
    }
    this.terminated = true;
    const err = new Error('WorkerPool terminated');
    for (const slot of this.slots) {
      slot.worker.terminate();
      if (slot.activeTask) {
        slot.activeTask.reject(err);
        slot.activeTask = null;
      }
    }
    while (this.queue.length > 0) {
      this.queue.shift()?.reject(err);
    }
  }

  private createSlot(): WorkerSlot {
    const worker = new Worker(new URL('./regionWorker.ts', import.meta.url), {
      type: 'module',
    });
    const slot: WorkerSlot = { worker, activeTask: null };
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      this.handleMessage(slot, event.data);
    };
    worker.onerror = (event: ErrorEvent) => {
      const task = slot.activeTask;
      slot.activeTask = null;
      task?.reject(new Error(event.message || 'Worker runtime error'));
      this.drainQueue();
    };
    return slot;
  }

  private enqueue(request: WorkerRequest, transfer: Transferable[]): Promise<WorkerResponse> {
    if (this.terminated) {
      return Promise.reject(new Error('WorkerPool is terminated'));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ request, transfer, resolve, reject });
      this.drainQueue();
    });
  }

  private handleMessage(slot: WorkerSlot, response: WorkerResponse): void {
    const task = slot.activeTask;
    slot.activeTask = null;
    if (!task) {
      this.disposeResponse(response);
      return;
    }
    if (response.kind === 'error') {
      task.reject(new Error(response.message));
    } else {
      task.resolve(response);
    }
    this.drainQueue();
  }

  private drainQueue(): void {
    if (this.terminated) {
      return;
    }
    for (const slot of this.slots) {
      if (slot.activeTask !== null) {
        continue;
      }
      const next = this.queue.shift();
      if (!next) {
        return;
      }
      slot.activeTask = next;
      slot.worker.postMessage(next.request, next.transfer);
    }
  }

  private disposeResponse(response: WorkerResponse): void {
    if (response.kind === 'renderRegionOk') {
      response.lodBitmap.close();
      response.fullBitmap?.close();
    }
  }
}

function defaultWorkerCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 0;
  return Math.max(1, Math.min(cores || DEFAULT_CONCURRENCY, MAX_WORKERS));
}
