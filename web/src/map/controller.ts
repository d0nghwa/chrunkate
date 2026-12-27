import {
  MASK_BYTES,
  type SelectMode,
  type SelectionStore,
} from '../edit/selectionStore';
import {
  type ChunkCoord,
  brushStampChunks,
  circleChunks,
  lineChunks,
  rectChunks,
} from '../edit/shapes';
import { RegionLoader } from '../workers/loader';
import type { WorkerPool } from '../workers/pool';
import {
  NETHER_DIMENSION_ID,
  type NetherViewMode,
  resolveRenderMode,
} from '../workers/protocol';
import type { RegionRequest } from '../workers/scheduler';
import { type ChunkMetaView, chunkSlot } from '../world/chunkMeta';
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
  blockToChunk,
  blockToRegion,
  fitBoundsCamera,
  panCamera,
  screenToWorld,
  visibleRegionBounds,
  worldToScreen,
  zoomCameraAt,
} from './camera';
import { DEFAULT_MAX_FULL_TILES, TileCache } from './tileCache';

export const LOD_FULL_THRESHOLD_PX = 96;
const REGION_GRID_THRESHOLD_PX = 24;
const CHUNK_GRID_THRESHOLD_PX = 12;
const HOVER_OUTLINE_MIN_CHUNK_PX = 4;
const PREFETCH_RING_REGIONS = 1;
const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const SPAWN_MARKER_RADIUS_PX = 7;
const BITS_PER_BYTE = 8;
const MIDDLE_MOUSE_BUTTON = 1;

export const BACKGROUND_COLOR = '#0c0b0b';
const LOADING_TILE_COLOR = '#1e1d1c';
const ERROR_TILE_COLOR = '#4a1d24';
const REGION_GRID_COLOR = 'rgba(244, 243, 242, 0.13)';
const CHUNK_GRID_COLOR = 'rgba(244, 243, 242, 0.06)';
const HOVER_CHUNK_COLOR = 'rgba(244, 243, 242, 0.85)';
const EXTERNAL_CHUNK_COLOR = 'rgba(245, 158, 11, 0.45)';
const SELECTION_FILL_COLOR = 'rgba(201, 59, 73, 0.42)';
const PREVIEW_ADD_FILL = 'rgba(118, 0, 12, 0.28)';
const PREVIEW_ADD_STROKE = '#e03a4a';
const PREVIEW_REMOVE_FILL = 'rgba(134, 187, 216, 0.24)';
const PREVIEW_REMOVE_STROKE = '#86bbd8';
const SPAWN_COLOR = '#e03a4a';
const ZOOM_RESET_PX_PER_BLOCK = 1;

export type MapTool = 'pan' | 'square' | 'circle' | 'brush';

export interface SpawnMarker {
  readonly x: number;
  readonly z: number;
}

export interface CursorBlock {
  readonly x: number;
  readonly z: number;
}

export interface HoverChunkData {
  readonly exists: boolean;
  readonly external: boolean;
  readonly fullStatus: boolean;
  readonly dataVersion: number;
  readonly inhabitedTicks: number;
  readonly lastUpdate: number;
  readonly byteSize: number;
}

export type HoverRegionStatus = 'absent-region' | 'loading' | 'error' | 'loaded';

export interface HoverChunkInfo {
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly rx: number;
  readonly rz: number;
  readonly status: HoverRegionStatus;
  readonly error: string | null;
  readonly chunk: HoverChunkData | null;
}

export interface MapControllerOptions {
  readonly maxFullTiles?: number;
  readonly selection?: SelectionStore;
  readonly onCursorBlockChange?: (block: CursorBlock | null) => void;
  readonly onHoverChunkChange?: (hover: HoverChunkInfo | null) => void;
  readonly onCameraChange?: (camera: CameraState) => void;
}

type DragAction =
  | { readonly kind: 'pan' }
  | { readonly kind: 'square'; readonly anchor: ChunkCoord; current: ChunkCoord; readonly mode: SelectMode }
  | { readonly kind: 'circle'; readonly center: ChunkCoord; edge: ChunkCoord; readonly mode: SelectMode }
  | { readonly kind: 'brush'; last: ChunkCoord; readonly mode: SelectMode };

export class MapController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly source: WorldSource;
  private readonly pool: WorkerPool;
  private readonly loader: RegionLoader;
  private readonly caches = new Map<string, TileCache>();
  private readonly maxFullTiles: number;
  private readonly selection: SelectionStore | null;
  private readonly unsubscribeSelection: (() => void) | null;
  private readonly onCursorBlockChange: ((block: CursorBlock | null) => void) | undefined;
  private readonly onHoverChunkChange: ((hover: HoverChunkInfo | null) => void) | undefined;
  private readonly onCameraChange: ((camera: CameraState) => void) | undefined;
  private readonly resizeObserver: ResizeObserver;
  private readonly idleResolvers: (() => void)[] = [];

  private dimension: DimensionListing | null = null;
  private netherView: NetherViewMode = 'auto';
  private spawn: SpawnMarker | null = null;
  private camera: CameraState = { centerX: 0, centerZ: 0, pxPerBlock: DEFAULT_PX_PER_BLOCK };
  private viewportWidth = 0;
  private viewportHeight = 0;
  private dpr = 1;
  private rafId: number | null = null;
  private tool: MapTool = 'pan';
  private selectMode: SelectMode = 'add';
  private brushRadius = 1;
  private spacePan = false;
  private activePointerId: number | null = null;
  private dragAction: DragAction | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private hoveredChunk: ChunkCoord | null = null;
  private lastHoverSignature: string | null = null;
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
    this.source = source;
    this.pool = pool;
    this.maxFullTiles = options.maxFullTiles ?? DEFAULT_MAX_FULL_TILES;
    this.selection = options.selection ?? null;
    this.unsubscribeSelection = this.selection
      ? this.selection.subscribe(() => this.requestRender())
      : null;
    this.onCursorBlockChange = options.onCursorBlockChange;
    this.onHoverChunkChange = options.onHoverChunkChange;
    this.onCameraChange = options.onCameraChange;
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
        this.emitHoverChunkIfChanged();
        this.requestRender();
      },
      onError: (key, message) => {
        this.activeCache()?.setError(key, message);
        this.emitHoverChunkIfChanged();
        this.requestRender();
      },
      onIdle: () => this.scheduleIdleFlush(),
    });

    this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
    this.resizeObserver.observe(canvas);
    this.syncCanvasSize();
    this.syncCursorClass();
    this.bindInputListeners();
  }

  setDimension(
    dimension: DimensionListing,
    spawn: SpawnMarker | null = null,
    initialCamera?: CameraState,
  ): void {
    this.cancelActiveDrag();
    this.dimension = dimension;
    this.spawn = spawn;
    this.clearHover();
    this.loader.setDimension(dimension.id, resolveRenderMode(dimension.id, this.netherView));
    if (!this.caches.has(dimension.id)) {
      this.caches.set(dimension.id, new TileCache(this.maxFullTiles));
    }
    this.setCamera(initialCamera ?? this.initialCamera(dimension, spawn));
  }

  setNetherView(view: NetherViewMode): void {
    if (this.netherView === view) {
      return;
    }
    this.netherView = view;
    this.caches.get(NETHER_DIMENSION_ID)?.clearBitmaps();
    if (this.dimension?.id === NETHER_DIMENSION_ID) {
      this.loader.setRenderMode(resolveRenderMode(this.dimension.id, view));
      this.scheduleViewport();
      this.requestRender();
    }
  }

  setTool(tool: MapTool): void {
    if (this.tool === tool) {
      return;
    }
    this.cancelActiveDrag();
    this.tool = tool;
    this.syncCursorClass();
    this.requestRender();
  }

  setSelectMode(mode: SelectMode): void {
    if (this.selectMode === mode) {
      return;
    }
    this.selectMode = mode;
    this.requestRender();
  }

  setBrushRadius(radius: number): void {
    if (!Number.isInteger(radius) || radius < 1) {
      throw new RangeError(`Brush radius must be an integer >= 1, got ${radius}`);
    }
    if (this.brushRadius === radius) {
      return;
    }
    this.brushRadius = radius;
    this.requestRender();
  }

  setSpacePan(active: boolean): void {
    if (this.spacePan === active) {
      return;
    }
    this.spacePan = active;
    this.syncCursorClass();
  }

  cancelActiveDrag(): void {
    if (this.dragAction?.kind === 'brush') {
      this.selection?.cancelBatch();
    }
    const pointerId = this.activePointerId;
    this.activePointerId = null;
    this.dragAction = null;
    if (pointerId !== null && this.canvas.hasPointerCapture(pointerId)) {
      this.canvas.releasePointerCapture(pointerId);
    }
    this.canvas.classList.remove('dragging');
    this.requestRender();
  }

  async ensureDimensionMeta(
    onProgress?: (scanned: number, total: number) => void,
  ): Promise<ReadonlyMap<RegionKey, ChunkMetaView>> {
    const dimension = this.dimension;
    const cache = this.activeCache();
    if (!dimension || !cache) {
      return new Map();
    }

    const total = dimension.regions.size;
    const missing: { key: RegionKey; rx: number; rz: number }[] = [];
    for (const [key, coord] of dimension.regions) {
      const cachedErr = cache.getError(key);
      if (cachedErr !== undefined) {
        throw new Error(`Region r.${coord.rx}.${coord.rz}.mca: ${cachedErr}`);
      }
      if (!cache.get(key)) {
        missing.push({ key, rx: coord.rx, rz: coord.rz });
      }
    }

    let completed = total - missing.length;
    onProgress?.(completed, total);

    let nextIndex = 0;
    let firstError: Error | null = null;
    const workerCount = Math.min(this.pool.size, missing.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (nextIndex < missing.length && firstError === null) {
        if (this.disposed || this.dimension?.id !== dimension.id) {
          firstError ??= new Error('Dimension changed while scanning metadata');
          return;
        }
        const item = missing[nextIndex++];
        if (!item) {
          return;
        }
        try {
          const bytes = await this.source.readRegion(dimension.id, item.rx, item.rz);
          if (firstError !== null || this.disposed || this.dimension?.id !== dimension.id) {
            return;
          }
          const metaBuffer = await this.pool.scanRegionMeta(bytes);
          if (!this.disposed && this.dimension?.id === dimension.id) {
            cache.setMeta(item.key, metaBuffer);
          }
          if (firstError === null) {
            completed += 1;
            onProgress?.(completed, total);
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          if (!this.disposed && this.dimension?.id === dimension.id) {
            cache.setError(item.key, message);
          }
          firstError ??= new Error(`Region r.${item.rx}.${item.rz}.mca: ${message}`);
          return;
        }
      }
    });
    await Promise.all(workers);
    if (firstError !== null) {
      throw firstError;
    }

    const metas = new Map<RegionKey, ChunkMetaView>();
    for (const key of dimension.regions.keys()) {
      const entry = cache.get(key);
      if (entry) {
        metas.set(key, entry.meta);
      }
    }
    return metas;
  }

  getCamera(): CameraState {
    return this.camera;
  }

  setCamera(camera: CameraState): void {
    this.camera = camera;
    this.onCameraChange?.(camera);
    this.scheduleViewport();
    this.requestRender();
  }

  zoomBy(factor: number): void {
    if (this.viewportWidth <= 0 || this.viewportHeight <= 0) {
      return;
    }
    const next = zoomCameraAt(
      this.camera,
      factor,
      this.viewportWidth / 2,
      this.viewportHeight / 2,
      this.viewportWidth,
      this.viewportHeight,
    );
    if (next !== this.camera) {
      this.setCamera(next);
    }
  }

  resetZoom(pxPerBlock = ZOOM_RESET_PX_PER_BLOCK): void {
    const next = { centerX: this.camera.centerX, centerZ: this.camera.centerZ, pxPerBlock };
    this.setCamera(next);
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
    this.cancelActiveDrag();
    this.unsubscribeSelection?.();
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

  private syncCursorClass(): void {
    const selecting = this.tool !== 'pan' && !this.spacePan;
    this.canvas.classList.toggle('tool-select', selecting);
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
    this.drawFrame();
  }

  private bindInputListeners(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerEnd);
    this.canvas.addEventListener('pointercancel', this.onPointerEnd);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private unbindInputListeners(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerEnd);
    this.canvas.removeEventListener('pointercancel', this.onPointerEnd);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.activePointerId !== null) {
      return;
    }
    const wantsPan =
      event.button === MIDDLE_MOUSE_BUTTON ||
      (event.button === 0 && (this.tool === 'pan' || this.spacePan || !this.selection));

    if (wantsPan) {
      this.startPan(event);
      return;
    }
    if (event.button !== 0 || !this.dimension || !this.selection) {
      return;
    }
    this.startSelectionDrag(event);
  };

  private startPan(event: PointerEvent): void {
    this.activePointerId = event.pointerId;
    this.dragAction = { kind: 'pan' };
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.canvas.classList.add('dragging');
    this.capturePointer(event);
  }

  private startSelectionDrag(event: PointerEvent): void {
    const chunk = this.clientToChunk(event.clientX, event.clientY);
    const mode: SelectMode = event.altKey ? flipSelectMode(this.selectMode) : this.selectMode;
    this.activePointerId = event.pointerId;

    switch (this.tool) {
      case 'square':
        this.dragAction = { kind: 'square', anchor: chunk, current: chunk, mode };
        this.requestRender();
        break;
      case 'circle':
        this.dragAction = { kind: 'circle', center: chunk, edge: chunk, mode };
        this.requestRender();
        break;
      case 'brush':
        if (this.dimension && this.selection) {
          this.selection.beginBatch(this.dimension.id);
          this.stampBrushAt(chunk, mode);
          this.dragAction = { kind: 'brush', last: chunk, mode };
        }
        break;
      case 'pan':
        this.activePointerId = null;
        return;
    }
    this.capturePointer(event);
  }

  private capturePointer(event: PointerEvent): void {
    if (event.isTrusted) {
      this.canvas.setPointerCapture(event.pointerId);
    }
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId === this.activePointerId && this.dragAction) {
      this.handleActiveDragMove(event, this.dragAction);
      return;
    }
    if (this.activePointerId !== null || !this.dimension) {
      return;
    }
    this.updateHoverFromPointer(event.clientX, event.clientY);
  };

  private handleActiveDragMove(event: PointerEvent, action: DragAction): void {
    if (action.kind === 'pan') {
      const dx = event.clientX - this.lastPointerX;
      const dy = event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.setCamera(panCamera(this.camera, dx, dy));
      return;
    }

    const chunk = this.clientToChunk(event.clientX, event.clientY);
    this.updateHoverFromPointer(event.clientX, event.clientY);
    switch (action.kind) {
      case 'square':
        if (chunk.cx !== action.current.cx || chunk.cz !== action.current.cz) {
          action.current = chunk;
          this.requestRender();
        }
        return;
      case 'circle':
        if (chunk.cx !== action.edge.cx || chunk.cz !== action.edge.cz) {
          action.edge = chunk;
          this.requestRender();
        }
        return;
      case 'brush':
        if (chunk.cx !== action.last.cx || chunk.cz !== action.last.cz) {
          for (const step of lineChunks(action.last, chunk)) {
            this.stampBrushAt(step, action.mode);
          }
          action.last = chunk;
        }
        return;
    }
  }

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) {
      return;
    }
    const action = this.dragAction;
    this.activePointerId = null;
    this.dragAction = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.canvas.classList.remove('dragging');

    if (!action) {
      return;
    }
    if (event.type === 'pointercancel') {
      if (action.kind === 'brush') {
        this.selection?.cancelBatch();
      }
      this.requestRender();
      return;
    }
    this.commitDragAction(action);
  };

  private commitDragAction(action: DragAction): void {
    if (!this.dimension || !this.selection) {
      return;
    }
    switch (action.kind) {
      case 'pan':
        return;
      case 'square':
        this.selection.applyChunks(
          this.dimension.id,
          rectChunks(action.anchor, action.current),
          action.mode,
          this.isChunkSelectable,
        );
        this.requestRender();
        return;
      case 'circle':
        this.selection.applyChunks(
          this.dimension.id,
          circleChunks(action.center, action.edge),
          action.mode,
          this.isChunkSelectable,
        );
        this.requestRender();
        return;
      case 'brush':
        this.selection.commitBatch();
        this.requestRender();
        return;
    }
  }

  private stampBrushAt(center: ChunkCoord, mode: SelectMode): void {
    if (!this.dimension || !this.selection) {
      return;
    }
    this.selection.applyChunks(
      this.dimension.id,
      brushStampChunks(center, this.brushRadius),
      mode,
      this.isChunkSelectable,
    );
  }

  private readonly isChunkSelectable = (key: RegionKey, slot: number): boolean => {
    if (!this.dimension?.regions.has(key)) {
      return false;
    }
    const tile = this.activeCache()?.get(key);
    return tile ? tile.meta.exists(slot) : true;
  };

  private readonly onPointerLeave = (): void => {
    if (this.activePointerId === null) {
      this.clearHover();
    }
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
    const next = zoomCameraAt(
      this.camera,
      factor,
      sx,
      sy,
      this.viewportWidth,
      this.viewportHeight,
    );
    if (next !== this.camera) {
      this.setCamera(next);
    }
  };

  private clientToChunk(clientX: number, clientY: number): ChunkCoord {
    const rect = this.canvas.getBoundingClientRect();
    const world = screenToWorld(
      this.camera,
      clientX - rect.left,
      clientY - rect.top,
      this.viewportWidth,
      this.viewportHeight,
    );
    return {
      cx: blockToChunk(Math.floor(world.wx)),
      cz: blockToChunk(Math.floor(world.wz)),
    };
  }

  private updateHoverFromPointer(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const world = screenToWorld(
      this.camera,
      clientX - rect.left,
      clientY - rect.top,
      this.viewportWidth,
      this.viewportHeight,
    );
    const blockX = Math.floor(world.wx);
    const blockZ = Math.floor(world.wz);
    this.onCursorBlockChange?.({ x: blockX, z: blockZ });

    const cx = blockToChunk(blockX);
    const cz = blockToChunk(blockZ);
    if (!this.hoveredChunk || this.hoveredChunk.cx !== cx || this.hoveredChunk.cz !== cz) {
      this.hoveredChunk = { cx, cz };
      this.requestRender();
    }
    this.emitHoverChunkIfChanged();
  }

  private clearHover(): void {
    const hadHover = this.hoveredChunk !== null || this.lastHoverSignature !== null;
    this.hoveredChunk = null;
    this.lastHoverSignature = null;
    if (hadHover) {
      this.onCursorBlockChange?.(null);
      this.onHoverChunkChange?.(null);
      this.requestRender();
    }
  }

  private emitHoverChunkIfChanged(): void {
    if (!this.hoveredChunk || !this.dimension) {
      return;
    }
    const info = this.buildHoverChunkInfo(this.hoveredChunk.cx, this.hoveredChunk.cz);
    const signature = `${info.chunkX},${info.chunkZ},${info.status},${info.error ?? ''},${info.chunk?.exists ? 1 : 0}`;
    if (signature === this.lastHoverSignature) {
      return;
    }
    this.lastHoverSignature = signature;
    this.onHoverChunkChange?.(info);
  }

  private buildHoverChunkInfo(chunkX: number, chunkZ: number): HoverChunkInfo {
    const rx = blockToRegion(chunkX * CHUNK_WIDTH);
    const rz = blockToRegion(chunkZ * CHUNK_WIDTH);
    const key = regionKey(rx, rz);

    if (!this.dimension?.regions.has(key)) {
      return { chunkX, chunkZ, rx, rz, status: 'absent-region', error: null, chunk: null };
    }

    const cache = this.activeCache();
    const error = cache?.getError(key);
    if (error !== undefined) {
      return { chunkX, chunkZ, rx, rz, status: 'error', error, chunk: null };
    }

    const tile = cache?.get(key);
    if (!tile) {
      return { chunkX, chunkZ, rx, rz, status: 'loading', error: null, chunk: null };
    }

    const slot = chunkSlot(
      modPositive(chunkX, REGION_CHUNKS_SIDE),
      modPositive(chunkZ, REGION_CHUNKS_SIDE),
    );
    const chunk: HoverChunkData = {
      exists: tile.meta.exists(slot),
      external: tile.meta.isExternal(slot),
      fullStatus: tile.meta.isFullStatus(slot),
      dataVersion: tile.meta.dataVersion(slot),
      inhabitedTicks: tile.meta.inhabited(slot),
      lastUpdate: tile.meta.lastUpdate(slot),
      byteSize: tile.meta.byteSize(slot),
    };
    return { chunkX, chunkZ, rx, rz, status: 'loaded', error: null, chunk };
  }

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
        if (entry && entry.lodBitmap !== null && (!wantFull || entry.fullBitmap !== null)) {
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
    this.drawToolOverlay(chunkPx);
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
    if (!tile || tile.lodBitmap === null) {
      this.ctx.fillStyle = LOADING_TILE_COLOR;
      this.ctx.fillRect(topLeft.x, topLeft.y, regionPx, regionPx);
    } else {
      const bitmap = wantFull && tile.fullBitmap ? tile.fullBitmap : tile.lodBitmap;
      if (wantFull && tile.fullBitmap) {
        cache.touchFull(key);
      }
      this.ctx.drawImage(bitmap, topLeft.x, topLeft.y, regionPx, regionPx);

      if (chunkPx >= HOVER_OUTLINE_MIN_CHUNK_PX) {
        this.drawExternalChunks(tile.meta, topLeft.x, topLeft.y, chunkPx);
      }
    }

    if (this.dimension && this.selection) {
      const mask = this.selection.getMask(this.dimension.id, key);
      if (mask) {
        this.drawRegionSelection(mask, topLeft.x, topLeft.y, chunkPx);
      }
    }
  }

  private drawRegionSelection(
    mask: Uint8Array,
    originX: number,
    originY: number,
    chunkPx: number,
  ): void {
    this.ctx.fillStyle = SELECTION_FILL_COLOR;
    for (let byteIndex = 0; byteIndex < MASK_BYTES; byteIndex += 1) {
      const byte = mask[byteIndex] ?? 0;
      if (byte === 0) {
        continue;
      }
      for (let bit = 0; bit < BITS_PER_BYTE; bit += 1) {
        if ((byte & (1 << bit)) === 0) {
          continue;
        }
        const slot = (byteIndex << 3) | bit;
        const cx = slot % REGION_CHUNKS_SIDE;
        const cz = Math.floor(slot / REGION_CHUNKS_SIDE);
        this.ctx.fillRect(originX + cx * chunkPx, originY + cz * chunkPx, chunkPx, chunkPx);
      }
    }
  }

  private drawToolOverlay(chunkPx: number): void {
    if (this.dragAction?.kind === 'square') {
      this.drawSquarePreview(this.dragAction.anchor, this.dragAction.current, this.dragAction.mode, chunkPx);
      return;
    }
    if (this.dragAction?.kind === 'circle') {
      this.drawCirclePreview(this.dragAction.center, this.dragAction.edge, this.dragAction.mode, chunkPx);
      return;
    }
    if (!this.hoveredChunk) {
      return;
    }
    if (this.tool === 'brush' && !this.spacePan && chunkPx >= HOVER_OUTLINE_MIN_CHUNK_PX) {
      this.drawBrushPreview(this.hoveredChunk, chunkPx);
      return;
    }
    if (chunkPx >= HOVER_OUTLINE_MIN_CHUNK_PX) {
      this.drawHoverOutline(this.hoveredChunk.cx, this.hoveredChunk.cz, chunkPx);
    }
  }

  private drawSquarePreview(
    anchor: ChunkCoord,
    current: ChunkCoord,
    mode: SelectMode,
    chunkPx: number,
  ): void {
    const minCx = Math.min(anchor.cx, current.cx);
    const maxCx = Math.max(anchor.cx, current.cx);
    const minCz = Math.min(anchor.cz, current.cz);
    const maxCz = Math.max(anchor.cz, current.cz);
    const pos = worldToScreen(
      this.camera,
      minCx * CHUNK_WIDTH,
      minCz * CHUNK_WIDTH,
      this.viewportWidth,
      this.viewportHeight,
    );
    const width = (maxCx - minCx + 1) * chunkPx;
    const height = (maxCz - minCz + 1) * chunkPx;
    this.ctx.fillStyle = mode === 'add' ? PREVIEW_ADD_FILL : PREVIEW_REMOVE_FILL;
    this.ctx.strokeStyle = mode === 'add' ? PREVIEW_ADD_STROKE : PREVIEW_REMOVE_STROKE;
    this.ctx.lineWidth = 1.5;
    this.ctx.fillRect(pos.x, pos.y, width, height);
    this.ctx.strokeRect(pos.x, pos.y, width, height);
  }

  private drawCirclePreview(
    center: ChunkCoord,
    edge: ChunkCoord,
    mode: SelectMode,
    chunkPx: number,
  ): void {
    const dx = edge.cx - center.cx;
    const dz = edge.cz - center.cz;
    const radiusSq = dx * dx + dz * dz;
    const bound = Math.floor(Math.sqrt(radiusSq));
    const visible = visibleRegionBounds(this.camera, this.viewportWidth, this.viewportHeight);
    const minOz = Math.max(-bound, visible.minRz * REGION_CHUNKS_SIDE - center.cz);
    const maxOz = Math.min(bound, (visible.maxRz + 1) * REGION_CHUNKS_SIDE - 1 - center.cz);

    this.ctx.fillStyle = mode === 'add' ? PREVIEW_ADD_FILL : PREVIEW_REMOVE_FILL;
    for (let oz = minOz; oz <= maxOz; oz += 1) {
      const rem = radiusSq - oz * oz;
      if (rem < 0) {
        continue;
      }
      const halfWidth = exactFloorSqrt(rem);
      const pos = worldToScreen(
        this.camera,
        (center.cx - halfWidth) * CHUNK_WIDTH,
        (center.cz + oz) * CHUNK_WIDTH,
        this.viewportWidth,
        this.viewportHeight,
      );
      this.ctx.fillRect(pos.x, pos.y, (halfWidth * 2 + 1) * chunkPx, chunkPx);
    }

    const centerPx = worldToScreen(
      this.camera,
      (center.cx + 0.5) * CHUNK_WIDTH,
      (center.cz + 0.5) * CHUNK_WIDTH,
      this.viewportWidth,
      this.viewportHeight,
    );
    const radiusPx = (Math.hypot(dx, dz) + 0.5) * chunkPx;
    this.ctx.strokeStyle = mode === 'add' ? PREVIEW_ADD_STROKE : PREVIEW_REMOVE_STROKE;
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.arc(centerPx.x, centerPx.y, radiusPx, 0, Math.PI * 2);
    this.ctx.stroke();
  }

  private drawBrushPreview(center: ChunkCoord, chunkPx: number): void {
    const stroke = this.selectMode === 'add' ? PREVIEW_ADD_STROKE : PREVIEW_REMOVE_STROKE;
    if (this.brushRadius === 1) {
      const pos = worldToScreen(
        this.camera,
        center.cx * CHUNK_WIDTH,
        center.cz * CHUNK_WIDTH,
        this.viewportWidth,
        this.viewportHeight,
      );
      this.ctx.strokeStyle = stroke;
      this.ctx.lineWidth = 1.5;
      this.ctx.strokeRect(pos.x, pos.y, chunkPx, chunkPx);
      return;
    }
    const centerPx = worldToScreen(
      this.camera,
      (center.cx + 0.5) * CHUNK_WIDTH,
      (center.cz + 0.5) * CHUNK_WIDTH,
      this.viewportWidth,
      this.viewportHeight,
    );
    const radiusPx = (this.brushRadius - 0.5) * chunkPx;
    this.ctx.strokeStyle = stroke;
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.arc(centerPx.x, centerPx.y, radiusPx, 0, Math.PI * 2);
    this.ctx.stroke();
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

  private drawHoverOutline(cx: number, cz: number, chunkPx: number): void {
    const pos = worldToScreen(
      this.camera,
      cx * CHUNK_WIDTH,
      cz * CHUNK_WIDTH,
      this.viewportWidth,
      this.viewportHeight,
    );
    this.ctx.strokeStyle = HOVER_CHUNK_COLOR;
    this.ctx.lineWidth = 1.5;
    this.ctx.strokeRect(pos.x, pos.y, chunkPx, chunkPx);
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
    const halfW = this.viewportWidth / (2 * this.camera.pxPerBlock);
    const halfH = this.viewportHeight / (2 * this.camera.pxPerBlock);
    const minWorldX = Math.floor((this.camera.centerX - halfW) / stepBlocks) * stepBlocks;
    const maxWorldX = Math.ceil((this.camera.centerX + halfW) / stepBlocks) * stepBlocks;
    const minWorldZ = Math.floor((this.camera.centerZ - halfH) / stepBlocks) * stepBlocks;
    const maxWorldZ = Math.ceil((this.camera.centerZ + halfH) / stepBlocks) * stepBlocks;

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

function exactFloorSqrt(value: number): number {
  let root = Math.floor(Math.sqrt(value));
  while ((root + 1) * (root + 1) <= value) {
    root += 1;
  }
  while (root * root > value) {
    root -= 1;
  }
  return root;
}

function flipSelectMode(mode: SelectMode): SelectMode {
  return mode === 'add' ? 'remove' : 'add';
}

function modPositive(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
