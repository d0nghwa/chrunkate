import { describe, expect, it } from 'vitest';
import { RegionScheduler } from '../../src/workers/scheduler';

describe('RegionScheduler', () => {
  it('prioritizes visible regions before prefetch and closer regions before farther', () => {
    const scheduler = new RegionScheduler();
    scheduler.updateViewport(
      [
        { rx: 3, rz: 0, visible: true, wantFull: true },
        { rx: 0, rz: 1, visible: false, wantFull: true },
        { rx: 1, rz: 0, visible: true, wantFull: true },
        { rx: 0, rz: 0, visible: true, wantFull: true },
      ],
      0.2,
      0.1,
    );

    expect(scheduler.takeNext()?.key).toBe('0,0');
    expect(scheduler.takeNext()?.key).toBe('1,0');
    expect(scheduler.takeNext()?.key).toBe('3,0');
    expect(scheduler.takeNext()?.key).toBe('0,1');
    expect(scheduler.takeNext()).toBeNull();
  });

  it('deduplicates in-flight work and schedules LOD-to-full upgrade cleanly', () => {
    const scheduler = new RegionScheduler();
    scheduler.updateViewport([{ rx: 0, rz: 0, visible: true, wantFull: false }], 0, 0);

    const lodJob = scheduler.takeNext();
    expect(lodJob?.wantFull).toBe(false);

    scheduler.updateViewport([{ rx: 0, rz: 0, visible: true, wantFull: false }], 0, 0);
    expect(scheduler.pendingCount()).toBe(0);

    scheduler.updateViewport([{ rx: 0, rz: 0, visible: true, wantFull: true }], 0, 0);
    expect(scheduler.pendingCount()).toBe(1);
    expect(scheduler.takeNext()).toBeNull();

    expect(scheduler.complete('0,0', lodJob!.generation)).toBe(true);
    const fullJob = scheduler.takeNext();
    expect(fullJob?.key).toBe('0,0');
    expect(fullJob?.wantFull).toBe(true);
  });

  it('invalidates stale generations on reset', () => {
    const scheduler = new RegionScheduler();
    scheduler.updateViewport([{ rx: -2, rz: -2, visible: true, wantFull: true }], -2, -2);
    const oldJob = scheduler.takeNext()!;

    const nextGen = scheduler.reset();
    expect(nextGen).toBe(oldJob.generation + 1);
    expect(scheduler.isIdle()).toBe(true);
    expect(scheduler.complete(oldJob.key, oldJob.generation)).toBe(false);
  });
});
