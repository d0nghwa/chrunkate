import { type RegionKey, regionKey } from '../world/types';

export interface RegionRequest {
  readonly rx: number;
  readonly rz: number;
  readonly visible: boolean;
  readonly wantFull: boolean;
}

export interface ScheduledRegionJob extends RegionRequest {
  readonly key: RegionKey;
  readonly generation: number;
}

interface InFlightState {
  readonly wantFull: boolean;
  readonly generation: number;
}

export class RegionScheduler {
  private generation = 0;
  private centerRx = 0;
  private centerRz = 0;
  private readonly pending = new Map<RegionKey, RegionRequest>();
  private readonly inFlight = new Map<RegionKey, InFlightState>();

  currentGeneration(): number {
    return this.generation;
  }

  pendingCount(): number {
    return this.pending.size;
  }

  inFlightCount(): number {
    return this.inFlight.size;
  }

  isIdle(): boolean {
    return this.pending.size === 0 && this.inFlight.size === 0;
  }

  updateViewport(
    requests: readonly RegionRequest[],
    centerRx: number,
    centerRz: number,
  ): void {
    this.centerRx = centerRx;
    this.centerRz = centerRz;
    this.pending.clear();

    for (const req of requests) {
      const key = regionKey(req.rx, req.rz);
      const active = this.inFlight.get(key);
      if (active && active.generation === this.generation && (!req.wantFull || active.wantFull)) {
        continue;
      }
      this.mergePending(key, req);
    }
  }

  takeNext(): ScheduledRegionJob | null {
    let bestKey: RegionKey | null = null;
    let bestReq: RegionRequest | null = null;
    let bestDistSq = Infinity;

    for (const [key, req] of this.pending) {
      if (this.inFlight.has(key)) {
        continue;
      }
      const distSq = this.distanceSq(req.rx, req.rz);
      if (isHigherPriority(req, key, distSq, bestReq, bestKey, bestDistSq)) {
        bestKey = key;
        bestReq = req;
        bestDistSq = distSq;
      }
    }

    if (bestKey === null || bestReq === null) {
      return null;
    }

    this.pending.delete(bestKey);
    this.inFlight.set(bestKey, {
      wantFull: bestReq.wantFull,
      generation: this.generation,
    });
    return { ...bestReq, key: bestKey, generation: this.generation };
  }

  complete(key: RegionKey, generation: number): boolean {
    if (generation !== this.generation) {
      return false;
    }
    this.inFlight.delete(key);
    return true;
  }

  reset(): number {
    this.generation += 1;
    this.pending.clear();
    this.inFlight.clear();
    return this.generation;
  }

  private mergePending(key: RegionKey, req: RegionRequest): void {
    const existing = this.pending.get(key);
    if (!existing) {
      this.pending.set(key, req);
      return;
    }
    this.pending.set(key, {
      rx: req.rx,
      rz: req.rz,
      visible: existing.visible || req.visible,
      wantFull: existing.wantFull || req.wantFull,
    });
  }

  private distanceSq(rx: number, rz: number): number {
    const dx = rx - this.centerRx;
    const dz = rz - this.centerRz;
    return dx * dx + dz * dz;
  }
}

function isHigherPriority(
  candidate: RegionRequest,
  candidateKey: RegionKey,
  candidateDistSq: number,
  best: RegionRequest | null,
  bestKey: RegionKey | null,
  bestDistSq: number,
): boolean {
  if (best === null || bestKey === null) {
    return true;
  }
  if (candidate.visible !== best.visible) {
    return candidate.visible;
  }
  if (candidateDistSq !== bestDistSq) {
    return candidateDistSq < bestDistSq;
  }
  return candidateKey < bestKey;
}
