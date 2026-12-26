import './styles.css';

import { MapController } from './map/controller';
import { WorkerPool } from './workers/pool';
import { DevServerWorldSource } from './world/devSource';
import type { DimensionListing, LevelInfo } from './world/types';

async function start(): Promise<void> {
  const canvas = document.getElementById('map');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing #map canvas element');
  }

  const source = new DevServerWorldSource();
  const pool = new WorkerPool();
  const controller = new MapController(canvas, source, pool);

  const [levelBytes, dimensions] = await Promise.all([
    source.readLevelDat(),
    source.listDimensions(),
  ]);
  if (dimensions.length === 0) {
    throw new Error('No region files found in world dimensions/');
  }

  const levelInfo = await pool.parseLevel(levelBytes);
  let activeIndex = findInitialDimensionIndex(dimensions, levelInfo);
  activateDimension(controller, dimensions[activeIndex]!, levelInfo);

  window.addEventListener('keydown', (event) => {
    const idx = Number.parseInt(event.key, 10) - 1;
    if (Number.isInteger(idx) && idx >= 0 && idx < dimensions.length && idx !== activeIndex) {
      activeIndex = idx;
      activateDimension(controller, dimensions[activeIndex]!, levelInfo);
    }
  });

  window.addEventListener('beforeunload', () => {
    controller.dispose();
    pool.terminate();
  });
}

function findInitialDimensionIndex(
  dimensions: readonly DimensionListing[],
  levelInfo: LevelInfo,
): number {
  const spawnIndex = dimensions.findIndex((dim) => dim.id === levelInfo.spawnDimension);
  return spawnIndex >= 0 ? spawnIndex : 0;
}

function activateDimension(
  controller: MapController,
  dimension: DimensionListing,
  levelInfo: LevelInfo,
): void {
  const spawn =
    dimension.id === levelInfo.spawnDimension
      ? { x: levelInfo.spawnX, z: levelInfo.spawnZ }
      : null;
  document.title = `Chrunkate — ${levelInfo.levelName} (${dimension.name})`;
  controller.setDimension(dimension, spawn);
}

start().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  document.body.innerText = `Chrunkate failed to start: ${message}`;
  throw err;
});
