import type { RegionKey, WorldSource } from '../world/types';
import { type RenderRegionResult, WorkerPool } from './pool';
import type { RegionRenderMode } from './protocol';
import { type RegionRequest, RegionScheduler, type ScheduledRegionJob } from './scheduler';

export interface RegionLoaderCallbacks {
  onLoaded(key: RegionKey, result: RenderRegionResult): void;
  onError(key: RegionKey, message: string): void;
  onIdle?(): void;
}

export class RegionLoader {
  private readonly scheduler = new RegionScheduler();
  private readonly source: WorldSource;
  private readonly pool: WorkerPool;
  private readonly callbacks: RegionLoaderCallbacks;
  private dimensionId: string | null = null;
  private renderMode: RegionRenderMode = 'top_down';
  private disposed = false;

  constructor(source: WorldSource, pool: WorkerPool, callbacks: RegionLoaderCallbacks) {
    this.source = source;
    this.pool = pool;
    this.callbacks = callbacks;
  }

  setDimension(dimensionId: string, renderMode: RegionRenderMode = 'top_down'): void {
    this.dimensionId = dimensionId;
    this.renderMode = renderMode;
    this.scheduler.reset();
  }

  setRenderMode(renderMode: RegionRenderMode): void {
    if (this.renderMode === renderMode) {
      return;
    }
    this.renderMode = renderMode;
    this.scheduler.reset();
  }

  updateViewport(
    requests: readonly RegionRequest[],
    centerRx: number,
    centerRz: number,
  ): void {
    if (this.disposed || this.dimensionId === null) {
      return;
    }
    this.scheduler.updateViewport(requests, centerRx, centerRz);
    this.pump();
  }

  isIdle(): boolean {
    return this.scheduler.isIdle();
  }

  dispose(): void {
    this.disposed = true;
    this.scheduler.reset();
  }

  private pump(): void {
    if (this.disposed || this.dimensionId === null) {
      return;
    }
    while (this.scheduler.inFlightCount() < this.pool.size) {
      const job = this.scheduler.takeNext();
      if (!job) {
        break;
      }
      this.runJob(this.dimensionId, this.renderMode, job);
    }
    if (this.scheduler.isIdle()) {
      this.callbacks.onIdle?.();
    }
  }

  private runJob(
    dimensionId: string,
    renderMode: RegionRenderMode,
    job: ScheduledRegionJob,
  ): void {
    this.source
      .readRegion(dimensionId, job.rx, job.rz)
      .then((bytes) => {
        if (this.disposed || job.generation !== this.scheduler.currentGeneration()) {
          return null;
        }
        return this.pool.renderRegion(bytes, job.wantFull, renderMode);
      })
      .then((result) => {
        const current = this.scheduler.complete(job.key, job.generation);
        if (!current || this.disposed) {
          if (result) {
            result.lodBitmap.close();
            result.fullBitmap?.close();
          }
          return;
        }
        if (result) {
          this.callbacks.onLoaded(job.key, result);
        }
        this.pump();
      })
      .catch((err: unknown) => {
        const current = this.scheduler.complete(job.key, job.generation);
        if (!current || this.disposed) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        this.callbacks.onError(job.key, message);
        this.pump();
      });
  }
}
