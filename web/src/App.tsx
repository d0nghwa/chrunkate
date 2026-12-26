import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type HoverChunkInfo, MapController } from './map/controller';
import { HoverStrip } from './ui/HoverStrip';
import { TopBar } from './ui/TopBar';
import { formatDimensionLabel } from './ui/format';
import { WorkerPool } from './workers/pool';
import { FileListWorldSource, type RelativeFileLike } from './world/fileListSource';
import type { DimensionListing, LevelInfo, WorldSource } from './world/types';

interface LoadedWorld {
  readonly source: WorldSource;
  readonly levelInfo: LevelInfo;
  readonly dimensions: readonly DimensionListing[];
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
  const openingRef = useRef(false);

  const [world, setWorld] = useState<LoadedWorld | null>(null);
  const [activeDimId, setActiveDimId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<HoverChunkInfo | null>(null);

  useEffect(() => {
    const pool = new WorkerPool();
    poolRef.current = pool;
    return () => {
      pool.terminate();
      poolRef.current = null;
    };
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
      onCursorBlockChange: (block) => {
        if (blockCoordsRef.current) {
          blockCoordsRef.current.textContent = block ? `${block.x}, ${block.z}` : '—';
        }
      },
      onHoverChunkChange: setHover,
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

  useEffect(() => {
    if (!world) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const idx = Number.parseInt(event.key, 10) - 1;
      const target = world.dimensions[idx];
      if (target && target.id !== activeDimId) {
        setActiveDimId(target.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [world, activeDimId]);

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
      const initialDim = findInitialDimensionId(dimensions, levelInfo);
      setError(null);
      setHover(null);
      setActiveDimId(initialDim);
      setWorld({ source, levelInfo, dimensions });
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

  return (
    <div className="app-shell">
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
        dimensions={world?.dimensions ?? []}
        activeDimensionId={activeDimId}
        error={error}
        onOpenWorld={handleOpenWorld}
        onSelectDimension={setActiveDimId}
        onDismissError={() => setError(null)}
      />

      <main className="viewport">
        <canvas ref={canvasRef} className="map-canvas" />

        {!world && (
          <div className="empty-overlay">
            <div className="empty-card">
              <h1 className="empty-title">Chrunkate</h1>
              <p className="empty-desc">
                Select a Minecraft Java Edition 26.x+ world folder to inspect regions and chunks.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-large"
                disabled={opening}
                onClick={handleOpenWorld}
              >
                {opening ? 'Opening…' : 'Open World Folder'}
              </button>
            </div>
          </div>
        )}
      </main>

      {world && <HoverStrip blockCoordsRef={blockCoordsRef} hover={hover} />}
    </div>
  );
}

function findInitialDimensionId(
  dimensions: readonly DimensionListing[],
  levelInfo: LevelInfo,
): string {
  const spawnMatch = dimensions.find((dim) => dim.id === levelInfo.spawnDimension);
  return spawnMatch?.id ?? dimensions[0]!.id;
}
