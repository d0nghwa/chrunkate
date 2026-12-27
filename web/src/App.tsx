import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  type FilterCriteria,
  applyFilterToDimension,
  createDefaultFilterCriteria,
  createEmptyFilterCriteria,
} from './edit/filter';
import {
  type MaskCombineMode,
  type SelectMode,
  SelectionStore,
} from './edit/selectionStore';
import { DEFAULT_PX_PER_BLOCK } from './map/camera';
import { type HoverChunkInfo, MapController, type MapTool } from './map/controller';
import { DimensionsCard } from './ui/DimensionsCard';
import { HoverStrip } from './ui/HoverStrip';
import { Icon } from './ui/Icon';
import { type ScanProgress, ToolBar } from './ui/ToolBar';
import { type DimensionPruneCount, TopBar } from './ui/TopBar';
import { ZoomControls } from './ui/ZoomControls';
import { formatDimensionLabel } from './ui/format';
import { WorkerPool } from './workers/pool';
import { NETHER_DIMENSION_ID, type NetherViewMode } from './workers/protocol';
import {
  type ExportProgress,
  type ExportSummary,
  exportWorldToOpfsZip,
  supportsOpfsExport,
  triggerFileDownload,
} from './world/exporter';
import { FileListWorldSource, type RelativeFileLike } from './world/fileListSource';
import type { DimensionListing, LevelInfo, WorldSource } from './world/types';

const ZOOM_STEP_FACTOR = 1.25;
const PERCENT_SCALE = 100;

interface LoadedWorld {
  readonly source: WorldSource;
  readonly levelInfo: LevelInfo;
  readonly dimensions: readonly DimensionListing[];
  readonly totalBytes: number;
}

export interface AppProps {
  readonly onControllerReady?: (controller: MapController | null) => void;
}

export function App({ onControllerReady }: AppProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const blockCoordsRef = useRef<HTMLSpanElement | null>(null);
  const poolRef = useRef<WorkerPool | null>(null);
  const controllerRef = useRef<MapController | null>(null);
  const selectionRef = useRef<SelectionStore>(new SelectionStore());
  const openingRef = useRef(false);
  const scanningRef = useRef(false);
  const exportingRef = useRef(false);
  const exportUrlRef = useRef<string | null>(null);

  const [world, setWorld] = useState<LoadedWorld | null>(null);
  const [activeDimId, setActiveDimId] = useState<string | null>(null);
  const [netherView, setNetherView] = useState<NetherViewMode>('auto');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<HoverChunkInfo | null>(null);
  const [tool, setTool] = useState<MapTool>('square');
  const [selectMode, setSelectMode] = useState<SelectMode>('add');
  const [brushRadius, setBrushRadius] = useState(1);
  const [filterOpen, setFilterOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [filterCriteria, setFilterCriteria] = useState<FilterCriteria>(createDefaultFilterCriteria);
  const [zoomPercent, setZoomPercent] = useState(Math.round(DEFAULT_PX_PER_BLOCK * PERCENT_SCALE));
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportSummary, setExportSummary] = useState<ExportSummary | null>(null);
  const [, setSelectionTick] = useState(0);

  useEffect(() => {
    const pool = new WorkerPool();
    poolRef.current = pool;
    return () => {
      pool.terminate();
      poolRef.current = null;
      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return selectionRef.current.subscribe(() => {
      setSelectionTick((tick) => tick + 1);
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const pool = poolRef.current;
    if (!world || !canvas || !pool) {
      controllerRef.current = null;
      onControllerReady?.(null);
      return;
    }

    const controller = new MapController(canvas, world.source, pool, {
      selection: selectionRef.current,
      onCursorBlockChange: (block) => {
        if (blockCoordsRef.current) {
          blockCoordsRef.current.textContent = block ? `${block.x}, ${block.z}` : '—';
        }
      },
      onHoverChunkChange: setHover,
      onCameraChange: (camera) => {
        const nextPercent = Math.round(camera.pxPerBlock * PERCENT_SCALE);
        setZoomPercent((prev) => (prev === nextPercent ? prev : nextPercent));
      },
    });
    controllerRef.current = controller;
    onControllerReady?.(controller);

    return () => {
      controller.dispose();
      controllerRef.current = null;
      onControllerReady?.(null);
    };
  }, [world, onControllerReady]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }
    controller.setTool(filterOpen ? 'pan' : tool);
    controller.setSelectMode(selectMode);
    controller.setBrushRadius(brushRadius);
    controller.setNetherView(netherView);
  }, [world, tool, filterOpen, selectMode, brushRadius, netherView]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!world || !controller || !activeDimId) {
      return;
    }
    const dim = world.dimensions.find((entry) => entry.id === activeDimId);
    if (!dim) {
      return;
    }
    const spawn =
      dim.id === world.levelInfo.spawnDimension
        ? { x: world.levelInfo.spawnX, z: world.levelInfo.spawnZ }
        : null;
    document.title = `Chrunkate — ${world.levelInfo.levelName} (${formatDimensionLabel(dim.id)})`;
    controller.setDimension(dim, spawn);
  }, [world, activeDimId]);

  const handleSelectTool = useCallback((nextTool: MapTool) => {
    setFilterOpen(false);
    setTool(nextTool);
  }, []);

  const handleSelectNetherView = useCallback((view: NetherViewMode) => {
    setNetherView(view);
    setActiveDimId(NETHER_DIMENSION_ID);
  }, []);

  const handleToggleSelectMode = useCallback(() => {
    setSelectMode((current) => (current === 'add' ? 'remove' : 'add'));
  }, []);

  const handleInvert = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || !activeDimId || scanningRef.current || exportingRef.current) {
      return;
    }
    scanningRef.current = true;
    try {
      const metas = await controller.ensureDimensionMeta((scanned, total) => {
        setScanProgress({ scanned, total });
      });
      selectionRef.current.invertDimension(activeDimId, metas);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      scanningRef.current = false;
      setScanProgress(null);
    }
  }, [activeDimId]);

  const handleClear = useCallback(() => {
    if (activeDimId && !exportingRef.current) {
      selectionRef.current.clearDimension(activeDimId);
    }
  }, [activeDimId]);

  const handleUndo = useCallback(() => {
    if (!exportingRef.current) {
      selectionRef.current.undo();
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (!exportingRef.current) {
      selectionRef.current.redo();
    }
  }, []);

  const handleApplyFilter = useCallback(
    async (mode: Extract<MaskCombineMode, 'add' | 'subtract'>) => {
      const controller = controllerRef.current;
      if (!controller || !activeDimId || scanningRef.current || exportingRef.current) {
        return;
      }
      scanningRef.current = true;
      try {
        const metas = await controller.ensureDimensionMeta((scanned, total) => {
          setScanProgress({ scanned, total });
        });
        applyFilterToDimension(selectionRef.current, activeDimId, metas, filterCriteria, mode);
        setError(null);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        scanningRef.current = false;
        setScanProgress(null);
      }
    },
    [activeDimId, filterCriteria],
  );

  const handleExport = useCallback(async () => {
    const pool = poolRef.current;
    if (!world || !pool || exportingRef.current || scanningRef.current) {
      return;
    }
    exportingRef.current = true;
    setExportSummary(null);
    setError(null);
    try {
      const { file, fileName, summary } = await exportWorldToOpfsZip({
        source: world.source,
        pool,
        selection: selectionRef.current,
        levelName: world.levelInfo.levelName,
        onProgress: setExportProgress,
      });
      exportUrlRef.current = triggerFileDownload(file, fileName, exportUrlRef.current);
      setExportSummary(summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      exportingRef.current = false;
      setExportProgress(null);
    }
  }, [world]);

  useEffect(() => {
    if (!world) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        controllerRef.current?.setSpacePan(true);
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        handleModifierShortcut(event, handleUndo, handleRedo);
        return;
      }
      handlePlainShortcut(event, world.dimensions, activeDimId, {
        onSelectDim: setActiveDimId,
        onTool: handleSelectTool,
        onToggleSelectMode: handleToggleSelectMode,
        onInvert: () => void handleInvert(),
        onToggleFilter: () => setFilterOpen((open) => !open),
        onToggleShortcuts: () => setShortcutsOpen((open) => !open),
        onEscape: () => {
          controllerRef.current?.cancelActiveDrag();
          setFilterOpen(false);
          setShortcutsOpen(false);
        },
      });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        controllerRef.current?.setSpacePan(false);
      }
    };
    const onBlur = () => controllerRef.current?.setSpacePan(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    world,
    activeDimId,
    handleSelectTool,
    handleToggleSelectMode,
    handleInvert,
    handleUndo,
    handleRedo,
  ]);

  const loadFiles = useCallback(async (files: readonly RelativeFileLike[]) => {
    const pool = poolRef.current;
    if (!pool || openingRef.current || files.length === 0) {
      return;
    }
    openingRef.current = true;
    setOpening(true);
    try {
      const source = new FileListWorldSource(files);
      const [levelBytes, dimensions] = await Promise.all([
        source.readLevelDat(),
        source.listDimensions(),
      ]);
      if (dimensions.length === 0) {
        throw new Error('No region files (.mca) found under dimensions/');
      }
      const levelInfo = await pool.parseLevel(levelBytes);
      const totalBytes = source.listExportFiles().reduce((sum, entry) => sum + entry.file.size, 0);
      const initialDim = findInitialDimensionId(dimensions, levelInfo);
      selectionRef.current.reset();
      setError(null);
      setHover(null);
      setFilterOpen(false);
      setShortcutsOpen(false);
      setScanProgress(null);
      setExportProgress(null);
      setExportSummary(null);
      setNetherView('auto');
      setActiveDimId(initialDim);
      setWorld({ source, levelInfo, dimensions, totalBytes });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }, []);

  const handleOpenWorld = useCallback(() => {
    const input = fileInputRef.current;
    if (!input || openingRef.current) {
      return;
    }
    input.value = '';
    input.click();
  }, []);

  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      void loadFiles(files);
    },
    [loadFiles],
  );

  const selectedCount = activeDimId ? selectionRef.current.selectedCount(activeDimId) : 0;
  const totalSelectedCount = selectionRef.current.totalSelectedCount();
  const dimensionCounts: readonly DimensionPruneCount[] = world
    ? world.dimensions.map((dim) => ({
        id: dim.id,
        label: formatDimensionLabel(dim.id),
        count: selectionRef.current.selectedCount(dim.id),
      }))
    : [];
  const canExport = supportsOpfsExport();
  const busy = scanProgress !== null || exportProgress !== null;

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col bg-canvas-backdrop text-fg">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="sr-only"
          aria-label="Select Minecraft world folder"
          onChange={handleInputChange}
        />

        <TopBar
          opening={opening}
          levelInfo={world?.levelInfo ?? null}
          worldSizeBytes={world?.totalBytes ?? 0}
          totalSelectedCount={totalSelectedCount}
          dimensionCounts={dimensionCounts}
          scanProgress={scanProgress}
          canExport={canExport}
          exportBusy={busy}
          exportProgress={exportProgress}
          exportSummary={exportSummary}
          error={error}
          shortcutsOpen={shortcutsOpen}
          onShortcutsOpenChange={setShortcutsOpen}
          onOpenWorld={handleOpenWorld}
          onExport={() => void handleExport()}
          onDismissExportSummary={() => setExportSummary(null)}
          onDismissError={() => setError(null)}
        />

        <main className="relative flex-1 overflow-hidden bg-canvas-backdrop">
          <canvas ref={canvasRef} className="map-canvas" />

          {world && (
            <>
              <ToolBar
                tool={tool}
                selectMode={selectMode}
                brushRadius={brushRadius}
                selectedCount={selectedCount}
                canUndo={selectionRef.current.canUndo()}
                canRedo={selectionRef.current.canRedo()}
                filterOpen={filterOpen}
                filterCriteria={filterCriteria}
                scanProgress={scanProgress}
                onToolChange={handleSelectTool}
                onSelectModeChange={setSelectMode}
                onBrushRadiusChange={setBrushRadius}
                onInvert={() => void handleInvert()}
                onClear={handleClear}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onFilterOpenChange={setFilterOpen}
                onFilterCriteriaChange={setFilterCriteria}
                onFilterReset={() => setFilterCriteria(createEmptyFilterCriteria())}
                onFilterApply={(mode) => void handleApplyFilter(mode)}
              />

              <DimensionsCard
                dimensions={world.dimensions}
                activeDimensionId={activeDimId}
                netherView={netherView}
                disabled={busy}
                onSelectDimension={setActiveDimId}
                onSelectNetherView={handleSelectNetherView}
              />

              <ZoomControls
                zoomPercent={zoomPercent}
                onZoomOut={() => controllerRef.current?.zoomBy(1 / ZOOM_STEP_FACTOR)}
                onZoomIn={() => controllerRef.current?.zoomBy(ZOOM_STEP_FACTOR)}
                onResetZoom={() => controllerRef.current?.resetZoom()}
              />
            </>
          )}

          {!world && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-4 rounded-xl border border-border-outer bg-surface-hud/95 p-8 text-center shadow-hud backdrop-blur-sm">
                <h1 className="m-0 text-title-md text-fg">Chrunkate</h1>
                <p className="m-0 text-body-sm text-fg-muted text-pretty">
                  Select a Minecraft Java Edition 26.x+ world folder to inspect regions and prune
                  unused chunks.
                </p>
                <Button variant="primary" disabled={opening} onClick={handleOpenWorld}>
                  <Icon name="folder_open" />
                  <span>{opening ? 'Opening…' : 'Open World Folder'}</span>
                </Button>
              </div>
            </div>
          )}
        </main>

        {world && <HoverStrip blockCoordsRef={blockCoordsRef} hover={hover} />}
      </div>
    </TooltipProvider>
  );
}

function findInitialDimensionId(
  dimensions: readonly DimensionListing[],
  levelInfo: LevelInfo,
): string {
  const spawnMatch = dimensions.find((dim) => dim.id === levelInfo.spawnDimension);
  return spawnMatch?.id ?? dimensions[0]!.id;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function handleModifierShortcut(
  event: KeyboardEvent,
  onUndo: () => void,
  onRedo: () => void,
): void {
  const key = event.key.toLowerCase();
  if (key === 'z' && !event.shiftKey) {
    event.preventDefault();
    onUndo();
    return;
  }
  if (key === 'y') {
    event.preventDefault();
    onRedo();
  }
}

interface PlainShortcutHandlers {
  readonly onSelectDim: (id: string) => void;
  readonly onTool: (tool: MapTool) => void;
  readonly onToggleSelectMode: () => void;
  readonly onInvert: () => void;
  readonly onToggleFilter: () => void;
  readonly onToggleShortcuts: () => void;
  readonly onEscape: () => void;
}

function handlePlainShortcut(
  event: KeyboardEvent,
  dimensions: readonly DimensionListing[],
  activeDimId: string | null,
  handlers: PlainShortcutHandlers,
): void {
  if (event.key === '?') {
    handlers.onToggleShortcuts();
    return;
  }
  const idx = Number.parseInt(event.key, 10) - 1;
  const target = dimensions[idx];
  if (target && target.id !== activeDimId) {
    handlers.onSelectDim(target.id);
    return;
  }
  switch (event.key.toLowerCase()) {
    case 'v':
      handlers.onTool('pan');
      return;
    case 'r':
      handlers.onTool('square');
      return;
    case 'c':
      handlers.onTool('circle');
      return;
    case 'b':
      handlers.onTool('brush');
      return;
    case 'x':
      handlers.onToggleSelectMode();
      return;
    case 'i':
      handlers.onInvert();
      return;
    case 'f':
      handlers.onToggleFilter();
      return;
    case 'escape':
      handlers.onEscape();
      return;
  }
}
