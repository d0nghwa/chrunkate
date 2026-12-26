import { RegionLoader } from '../workers/loader';
import type { WorkerPool } from '../workers/pool';
import type { RegionRequest } from '../workers/scheduler';
import {
  CHUNK_WIDTH,
  type DimensionListing,
  REGION_BLOCKS,
  REGION_CHUNKS_SIDE,
  type RegionKey,
  type WorldSource,
  regionKey,
} from '../world/types';
import {
  type CameraState,
  DEFAULT_PX_PER_BLOCK,
  fitBoundsCamera,
  panCamera,
  visibleRegionBounds,
  worldToScreen,
  zoomCameraAt,
} from './camera';
import { DEFAULT_MAX_FULL_TILES, TileCache } from './tileCache';

export const LOD_FULL_THRESHOLD_PX = 96;
const REGION_GRID_THRESHOLD_PX = 24;
const CHUNK_GRID_THRESHOLD_PX = 12;
const PREFETCH_RING_REGIONS = 1;
const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const SPAWN_MARKER_RADIUS_PX = 7;

export const BACKGROUND_COLOR = '#12151a';
const LOADING_TILE_COLOR = '#1b2029';
const ERROR_TILE_COLOR = '#4a1d24';
const REGION_GRID_COLOR = 'rgba(255, 255, 255, 0.16)';
const CHUNK_GRID_COLOR = 'rgba(255, 255, 255, 0.08)';
const EXTERNAL_CHUNK_COLOR = 'rgba(245, 158, 11, 0.45)';
const SPAWN_COLOR = '#ef4444';

export interface SpawnMarker {
  readonly x: number;
  readonly z: number;
}

export interface MapControllerOptions {
  readonly maxFullTiles?: number;
}

export class MapController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly loader: RegionLoader;
  private readonly caches = new Map<string, TileCache>();
  private readonly maxFullTiles: number;
  private readonly resizeObserver: ResizeObserver;
  private readonly idleResolvers: (() => void)[] = [];

  private dimension: DimensionListing | null = null;
  private spawn: SpawnMarker | null = null;
  private camera: CameraState = { centerX: 0, centerZ: 0, pxPerBlock: DEFAULT_PX_PER_BLOCK };
  private viewportWidth = 0;
  private viewportHeight = 0;
  private dpr = 1;
  private rafId: number | null = null;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    source: WorldSource,
    pool: WorkerPool,
    options: MapControllerOptions = {},
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas rendering context');
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.maxFullTiles = options.maxFullTiles ?? DEFAULT_MAX_FULL_TILES;
    this.loader = new RegionLoader(source, pool, {
      onLoaded: (key, result) => {
        const cache = this.activeCache();
        if (!cache) {
          result.lodBitmap.close();
          result.fullBitmap?.close();
          return;
        }
        cache.setTile(
          key,
          result.lodBitmap,
          result.fullBitmap,
          result.metaBuffer,
          this.currentVisibleKeys(),
        );
        this.requestRender();
      },
      onError: (key, message) => {
        this.activeCache()?.setError(key, message);
        this.requestRender();
      },
      onIdle: () => this.scheduleIdleFlush(),
    });

    this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
    this.resizeObserver.observe(canvas);
    this.syncCanvasSize();
    this.bindInputListeners();
  }

  setDimension(
    dimension: DimensionListing,
    spawn: SpawnMarker | null = null,
    initialCamera?: CameraState,
  ): void {
    this.dimension = dimension;
    this.spawn = spawn;
    this.loader.setDimension(dimension.id);
    if (!this.caches.has(dimension.id)) {
      this.caches.set(dimension.id, new TileCache(this.maxFullTiles));
    }
    this.camera = initialCamera ?? this.initialCamera(dimension, spawn);
    this.scheduleViewport();
    this.requestRender();
  }

  getCamera(): CameraState {
    return this.camera;
  }

  setCamera(camera: CameraState): void {
    this.camera = camera;
    this.scheduleViewport();
    this.requestRender();
  }

  getActiveTileCache(): TileCache | null {
    return this.activeCache();
  }

  waitUntilIdle(): Promise<void> {
    if (this.loader.isIdle() && this.rafId === null) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.idleResolvers.push(resolve);
      this.requestRender();
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.unbindInputListeners();
    this.resizeObserver.disconnect();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.loader.dispose();
    for (const cache of this.caches.values()) {
      cache.dispose();
    }
    this.caches.clear();
    this.flushIdleResolvers();
  }

  private activeCache(): TileCache | null {
    if (!this.dimension) {
      return null;
    }
    return this.caches.get(this.dimension.id) ?? null;
  }

  private initialCamera(dimension: DimensionListing, spawn: SpawnMarker | null): CameraState {
    if (spawn) {
      return { centerX: spawn.x, centerZ: spawn.z, pxPerBlock: DEFAULT_PX_PER_BLOCK };
    }
    return fitBoundsCamera(dimension.bounds, this.viewportWidth, this.viewportHeight);
  }

  private syncCanvasSize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || 1));
    const height = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || 1));
    const dpr = Math.max(1, window.devicePixelRatio || 1);

    if (width === this.viewportWidth && height === this.viewportHeight && dpr === this.dpr) {
      return;
    }
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.scheduleViewport();
    this.requestRender();
  }

  private bindInputListeners(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerEnd);
    this.canvas.addEventListener('pointercancel', this.onPointerEnd);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private unbindInputListeners(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerEnd);
    this.canvas.removeEventListener('pointercancel', this.onPointerEnd);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.activePointerId !== null) {
      return;
    }
    this.activePointerId = event.pointerId;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add('dragging');
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) {
      return;
    }
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.camera = panCamera(this.camera, dx, dy);
    this.scheduleViewport();
    this.requestRender();
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) {
      return;
    }
    this.activePointerId = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.canvas.classList.remove('dragging');
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
    this.camera = zoomCameraAt(
      this.camera,
      factor,
      sx,
      sy,
      this.viewportWidth,
      this.viewportHeight,
    );
    this.scheduleViewport();
    this.requestRender();
  };

  private wantFullResolution(): boolean {
    return this.camera.pxPerBlock * REGION_BLOCKS >= LOD_FULL_THRESHOLD_PX;
  }

  private currentVisibleKeys(): Set<RegionKey> {
    const keys = new Set<RegionKey>();
    if (!this.dimension) {
      return keys;
    }
    const bounds = visibleRegionBounds(this.camera, this.viewportWidth, this.viewportHeight);
    for (let rz = bounds.minRz; rz <= bounds.maxRz; rz += 1) {
      for (let rx = bounds.minRx; rx <= bounds.maxRx; rx += 1) {
        const key = regionKey(rx, rz);
        if (this.dimension.regions.has(key)) {
          keys.add(key);
        }
      }
    }
    return keys;
  }

  private scheduleViewport(): void {
    const cache = this.activeCache();
    if (!this.dimension || !cache) {
      return;
    }
    const wantFull = this.wantFullResolution();
    const visible = visibleRegionBounds(this.camera, this.viewportWidth, this.viewportHeight);
    const expanded = visibleRegionBounds(
      this.camera,
      this.viewportWidth,
      this.viewportHeight,
      PREFETCH_RING_REGIONS,
    );
    const requests: RegionRequest[] = [];

    for (let rz = expanded.minRz; rz <= expanded.maxRz; rz += 1) {
      for (let rx = expanded.minRx; rx <= expanded.maxRx; rx += 1) {
        const key = regionKey(rx, rz);
        if (!this.dimension.regions.has(key) || cache.getError(key) !== undefined) {
          continue;
        }
        const entry = cache.get(key);
        if (entry && (!wantFull || entry.fullBitmap !== null)) {
          continue;
        }
        const isVisible =
          rx >= visible.minRx && rx <= visible.maxRx && rz >= visible.minRz && rz <= visible.maxRz;
        requests.push({ rx, rz, visible: isVisible, wantFull });
      }
    }

    const centerRx = this.camera.centerX / REGION_BLOCKS;
    const centerRz = this.camera.centerZ / REGION_BLOCKS;
    this.loader.updateViewport(requests, centerRx, centerRz);
  }

  private requestRender(): void {
    if (this.disposed || this.rafId !== null) {
      return;
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.drawFrame();
      if (this.loader.isIdle()) {
        this.flushIdleResolvers();
      }
    });
  }

  private scheduleIdleFlush(): void {
    if (this.rafId === null) {
      this.requestRender();
    }
  }

  private flushIdleResolvers(): void {
    while (this.idleResolvers.length > 0) {
      this.idleResolvers.shift()?.();
    }
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = BACKGROUND_COLOR;
    ctx.fillRect(0, 0, this.viewportWidth, this.viewportHeight);

    const cache = this.activeCache();
    if (!this.dimension || !cache) {
      return;
    }

    const regionPx = this.camera.pxPerBlock * REGION_BLOCKS;
    const chunkPx = this.camera.pxPerBlock * CHUNK_WIDTH;
    const wantFull = regionPx >= LOD_FULL_THRESHOLD_PX;
    const visible = visibleRegionBounds(this.camera, this.viewportWidth, this.viewportHeight);
    const visibleKeys = new Set<RegionKey>();

    ctx.imageSmoothingEnabled = this.camera.pxPerBlock < 1;

    for (let rz = visible.minRz; rz <= visible.maxRz; rz += 1) {
      for (let rx = visible.minRx; rx <= visible.maxRx; rx += 1) {
        const key = regionKey(rx, rz);
        if (!this.dimension.regions.has(key)) {
          continue;
        }
        visibleKeys.add(key);
        this.drawRegion(rx, rz, key, regionPx, chunkPx, wantFull, cache);
      }
    }

    cache.evictFullIfNeeded(visibleKeys);
    this.drawGrids(visible, regionPx, chunkPx);
    if (this.spawn) {
      this.drawSpawnMarker(this.spawn);
    }
  }

  private drawRegion(
    rx: number,
    rz: number,
    key: RegionKey,
    regionPx: number,
    chunkPx: number,
    wantFull: boolean,
    cache: TileCache,
  ): void {
    const topLeft = worldToScreen(
      this.camera,
      rx * REGION_BLOCKS,
      rz * REGION_BLOCKS,
      this.viewportWidth,
      this.viewportHeight,
    );

    if (cache.getError(key) !== undefined) {
      this.ctx.fillStyle = ERROR_TILE_COLOR;
      this.ctx.fillRect(topLeft.x, topLeft.y, regionPx, regionPx);
      return;
    }

    const tile = cache.get(key);
    if (!tile) {
      this.ctx.fillStyle = LOADING_TILE_COLOR;
      this.ctx.fillRect(topLeft.x, topLeft.y, regionPx, regionPx);
      return;
    }

    const bitmap = wantFull && tile.fullBitmap ? tile.fullBitmap : tile.lodBitmap;
    if (wantFull && tile.fullBitmap) {
      cache.touchFull(key);
    }
    this.ctx.drawImage(bitmap, topLeft.x, topLeft.y, regionPx, regionPx);

    if (chunkPx >= 4) {
      this.drawExternalChunks(tile.meta, topLeft.x, topLeft.y, chunkPx);
    }
  }

  private drawExternalChunks(
    meta: { isExternal(slot: number): boolean },
    originX: number,
    originY: number,
    chunkPx: number,
  ): void {
    this.ctx.fillStyle = EXTERNAL_CHUNK_COLOR;
    for (let cz = 0; cz < REGION_CHUNKS_SIDE; cz += 1) {
      for (let cx = 0; cx < REGION_CHUNKS_SIDE; cx += 1) {
        const slot = cz * REGION_CHUNKS_SIDE + cx;
        if (!meta.isExternal(slot)) {
          continue;
        }
        this.ctx.fillRect(originX + cx * chunkPx, originY + cz * chunkPx, chunkPx, chunkPx);
      }
    }
  }

  private drawGrids(
    visible: { minRx: number; maxRx: number; minRz: number; maxRz: number },
    regionPx: number,
    chunkPx: number,
  ): void {
    if (chunkPx >= CHUNK_GRID_THRESHOLD_PX) {
      this.drawGridLines(CHUNK_WIDTH, CHUNK_GRID_COLOR);
    }
    if (regionPx >= REGION_GRID_THRESHOLD_PX) {
      this.drawRegionGridLines(visible);
    }
  }

  private drawRegionGridLines(visible: {
    minRx: number;
    maxRx: number;
    minRz: number;
    maxRz: number;
  }): void {
    const ctx = this.ctx;
    ctx.strokeStyle = REGION_GRID_COLOR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let rx = visible.minRx; rx <= visible.maxRx + 1; rx += 1) {
      const { x } = worldToScreen(
        this.camera,
        rx * REGION_BLOCKS,
        0,
        this.viewportWidth,
        this.viewportHeight,
      );
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.viewportHeight);
    }
    for (let rz = visible.minRz; rz <= visible.maxRz + 1; rz += 1) {
      const { y } = worldToScreen(
        this.camera,
        0,
        rz * REGION_BLOCKS,
        this.viewportWidth,
        this.viewportHeight,
      );
      ctx.moveTo(0, y);
      ctx.lineTo(this.viewportWidth, y);
    }
    ctx.stroke();
  }

  private drawGridLines(stepBlocks: number, color: string): void {
    const ctx = this.ctx;
    const minWorldX =
      Math.floor((this.camera.centerX - this.viewportWidth / (2 * this.camera.pxPerBlock)) / stepBlocks) *
      stepBlocks;
    const maxWorldX =
      Math.ceil((this.camera.centerX + this.viewportWidth / (2 * this.camera.pxPerBlock)) / stepBlocks) *
      stepBlocks;
    const minWorldZ =
      Math.floor((this.camera.centerZ - this.viewportHeight / (2 * this.camera.pxPerBlock)) / stepBlocks) *
      stepBlocks;
    const maxWorldZ =
      Math.ceil((this.camera.centerZ + this.viewportHeight / (2 * this.camera.pxPerBlock)) / stepBlocks) *
      stepBlocks;

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wx = minWorldX; wx <= maxWorldX; wx += stepBlocks) {
      const { x } = worldToScreen(this.camera, wx, 0, this.viewportWidth, this.viewportHeight);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.viewportHeight);
    }
    for (let wz = minWorldZ; wz <= maxWorldZ; wz += stepBlocks) {
      const { y } = worldToScreen(this.camera, 0, wz, this.viewportWidth, this.viewportHeight);
      ctx.moveTo(0, y);
      ctx.lineTo(this.viewportWidth, y);
    }
    ctx.stroke();
  }

  private drawSpawnMarker(spawn: SpawnMarker): void {
    const pos = worldToScreen(
      this.camera,
      spawn.x,
      spawn.z,
      this.viewportWidth,
      this.viewportHeight,
    );
    const ctx = this.ctx;
    ctx.strokeStyle = SPAWN_COLOR;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pos.x - SPAWN_MARKER_RADIUS_PX, pos.y);
    ctx.lineTo(pos.x + SPAWN_MARKER_RADIUS_PX, pos.y);
    ctx.moveTo(pos.x, pos.y - SPAWN_MARKER_RADIUS_PX);
    ctx.lineTo(pos.x, pos.y + SPAWN_MARKER_RADIUS_PX);
    ctx.stroke();
  }
}
