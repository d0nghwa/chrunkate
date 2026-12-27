import { afterEach, describe, expect, it } from 'vitest';
import { SelectionStore } from '../../src/edit/selectionStore';
import { worldToScreen } from '../../src/map/camera';
import {
  BACKGROUND_COLOR,
  type CursorBlock,
  type HoverChunkInfo,
  MapController,
} from '../../src/map/controller';
import { WorkerPool } from '../../src/workers/pool';
import { CHUNK_WIDTH, REGION_BLOCKS, REGION_CHUNKS, REGION_CHUNKS_SIDE } from '../../src/world/types';
import {
  FIXTURE_LEVEL_URL,
  FIXTURE_REGION_NEG1_POS1_URL,
  FIXTURE_REGION_NEG2_NEG2_URL,
  MemoryWorldSource,
  createDimensionListing,
  fetchFixtureBytes,
} from './fixtures';

const VIEWPORT_SIZE = 512;
const BG_RGB = [
  Number.parseInt(BACKGROUND_COLOR.slice(1, 3), 16),
  Number.parseInt(BACKGROUND_COLOR.slice(3, 5), 16),
  Number.parseInt(BACKGROUND_COLOR.slice(5, 7), 16),
] as const;

describe('MapController Canvas integration', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  function createCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.style.width = `${VIEWPORT_SIZE}px`;
    canvas.style.height = `${VIEWPORT_SIZE}px`;
    canvas.style.display = 'block';
    document.body.style.margin = '0';
    document.body.appendChild(canvas);
    cleanups.push(() => canvas.remove());
    return canvas;
  }

  function createPool(size = 2): WorkerPool {
    const pool = new WorkerPool(size);
    cleanups.push(() => pool.terminate());
    return pool;
  }

  function readCssPixel(
    canvas: HTMLCanvasElement,
    cssX: number,
    cssY: number,
  ): [number, number, number, number] {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Missing 2D context');
    }
    const dpr = window.devicePixelRatio || 1;
    const data = ctx.getImageData(Math.round(cssX * dpr), Math.round(cssY * dpr), 1, 1).data;
    return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
  }

  async function buildFixtureSource(includeCorrupt = false): Promise<MemoryWorldSource> {
    const [levelBuf, rNeg2Buf, rNeg1Buf] = await Promise.all([
      fetchFixtureBytes(FIXTURE_LEVEL_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL),
    ]);
    const coords = [
      { rx: -2, rz: -2 },
      { rx: -1, rz: 1 },
    ];
    const data = new Map<string, Uint8Array>([
      ['minecraft:overworld:-2,-2', new Uint8Array(rNeg2Buf)],
      ['minecraft:overworld:-1,1', new Uint8Array(rNeg1Buf)],
    ]);
    if (includeCorrupt) {
      coords.push({ rx: 0, rz: 0 });
      data.set('minecraft:overworld:0,0', new Uint8Array([1, 2, 3, 4]));
    }
    const overworld = createDimensionListing('minecraft:overworld', coords);
    return new MemoryWorldSource(new Uint8Array(levelBuf), [overworld], data);
  }

  it('renders populated chunk pixels at projected coordinates and leaves absent chunks background', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = await buildFixtureSource();
    const [overworld] = await source.listDimensions();

    const controller = new MapController(canvas, source, pool);
    cleanups.push(() => controller.dispose());
    controller.setDimension(overworld!, null);
    controller.setCamera({
      centerX: -2 * REGION_BLOCKS + REGION_BLOCKS / 2,
      centerZ: -2 * REGION_BLOCKS + REGION_BLOCKS / 2,
      pxPerBlock: 1,
    });
    await controller.waitUntilIdle();

    const tile = controller.getActiveTileCache()?.get('-2,-2');
    expect(tile?.fullBitmap?.width).toBe(REGION_BLOCKS);

    let fullSlot = -1;
    let emptySlot = -1;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (fullSlot === -1 && tile!.meta.isFullStatus(slot)) fullSlot = slot;
      if (emptySlot === -1 && !tile!.meta.exists(slot)) emptySlot = slot;
    }
    expect(fullSlot).toBeGreaterThanOrEqual(0);
    expect(emptySlot).toBeGreaterThanOrEqual(0);

    const fullCenter = chunkCenterWorld(-2, -2, fullSlot);
    const fullScreen = worldToScreen(
      controller.getCamera(),
      fullCenter.wx,
      fullCenter.wz,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    const fullPixel = readCssPixel(canvas, fullScreen.x, fullScreen.y);
    expect(fullPixel[3]).toBe(255);
    expect(fullPixel.slice(0, 3)).not.toEqual([...BG_RGB]);

    const emptyCenter = chunkCenterWorld(-2, -2, emptySlot);
    const emptyScreen = worldToScreen(
      controller.getCamera(),
      emptyCenter.wx,
      emptyCenter.wz,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    const emptyPixel = readCssPixel(canvas, emptyScreen.x, emptyScreen.y);
    expect(emptyPixel).toEqual([...BG_RGB, 255]);

    const shiftBlocksX = 64;
    const shiftBlocksZ = 32;
    controller.setCamera({
      centerX: controller.getCamera().centerX + shiftBlocksX,
      centerZ: controller.getCamera().centerZ + shiftBlocksZ,
      pxPerBlock: 1,
    });
    await controller.waitUntilIdle();

    const shiftedScreen = worldToScreen(
      controller.getCamera(),
      fullCenter.wx,
      fullCenter.wz,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    expect(shiftedScreen.x).toBeCloseTo(fullScreen.x - shiftBlocksX, 5);
    expect(shiftedScreen.y).toBeCloseTo(fullScreen.y - shiftBlocksZ, 5);
    expect(readCssPixel(canvas, shiftedScreen.x, shiftedScreen.y)).toEqual(fullPixel);
  });

  it('upgrades from 64px LOD to 512px full tile when zooming past the LOD threshold', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = await buildFixtureSource();
    const [overworld] = await source.listDimensions();

    const controller = new MapController(canvas, source, pool);
    cleanups.push(() => controller.dispose());
    controller.setDimension(overworld!, null, {
      centerX: -768,
      centerZ: -768,
      pxPerBlock: 0.1,
    });
    await controller.waitUntilIdle();

    const tileAfterLod = controller.getActiveTileCache()?.get('-2,-2');
    expect(tileAfterLod?.lodBitmap?.width).toBe(64);
    expect(tileAfterLod?.fullBitmap).toBeNull();

    controller.setCamera({
      centerX: -768,
      centerZ: -768,
      pxPerBlock: 0.5,
    });
    await controller.waitUntilIdle();

    const tileAfterZoom = controller.getActiveTileCache()?.get('-2,-2');
    expect(tileAfterZoom?.fullBitmap?.width).toBe(REGION_BLOCKS);
  });

  it('caches corrupt region errors and does not retry infinitely on camera updates', async () => {
    const canvas = createCanvas();
    const pool = createPool(1);
    const source = await buildFixtureSource(true);
    const [overworld] = await source.listDimensions();

    const controller = new MapController(canvas, source, pool);
    cleanups.push(() => controller.dispose());
    controller.setDimension(overworld!, null);
    controller.setCamera({ centerX: 256, centerZ: 256, pxPerBlock: 0.5 });
    await controller.waitUntilIdle();

    expect(controller.getActiveTileCache()?.getError('0,0')).toMatch(/Anvil header/i);
    expect(source.readCount('minecraft:overworld', 0, 0)).toBe(1);

    controller.setCamera({ centerX: 280, centerZ: 260, pxPerBlock: 0.6 });
    await controller.waitUntilIdle();
    expect(source.readCount('minecraft:overworld', 0, 0)).toBe(1);
  });

  it('emits hover block and chunk metadata on pointermove and clears on pointerleave', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = await buildFixtureSource();
    const [overworld] = await source.listDimensions();

    let lastBlock: CursorBlock | null = null;
    let lastHover: HoverChunkInfo | null = null;
    const controller = new MapController(canvas, source, pool, {
      onCursorBlockChange: (block) => {
        lastBlock = block;
      },
      onHoverChunkChange: (hover) => {
        lastHover = hover;
      },
    });
    cleanups.push(() => controller.dispose());
    controller.setDimension(overworld!, null, {
      centerX: -768,
      centerZ: -768,
      pxPerBlock: 1,
    });
    await controller.waitUntilIdle();

    const tile = controller.getActiveTileCache()?.get('-2,-2');
    let fullSlot = -1;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (tile!.meta.isFullStatus(slot)) {
        fullSlot = slot;
        break;
      }
    }
    expect(fullSlot).toBeGreaterThanOrEqual(0);

    const center = chunkCenterWorld(-2, -2, fullSlot);
    const screen = worldToScreen(
      controller.getCamera(),
      center.wx,
      center.wz,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );

    expect(lastBlock).toEqual({ x: Math.floor(center.wx), z: Math.floor(center.wz) });
    expect(lastHover).not.toBeNull();
    expect(lastHover!.status).toBe('loaded');
    expect(lastHover!.rx).toBe(-2);
    expect(lastHover!.rz).toBe(-2);
    expect(lastHover!.chunk?.exists).toBe(true);
    expect(lastHover!.chunk?.fullStatus).toBe(true);
    expect(lastHover!.chunk?.dataVersion).toBeGreaterThanOrEqual(4786);

    canvas.dispatchEvent(new PointerEvent('pointerleave'));
    expect(lastBlock).toBeNull();
    expect(lastHover).toBeNull();
  });

  it('selects chunks with square, circle, brush, alt-deselect, space-pan, and scans offscreen meta', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = await buildFixtureSource();
    const [overworld] = await source.listDimensions();
    const selection = new SelectionStore();

    const controller = new MapController(canvas, source, pool, { selection });
    cleanups.push(() => controller.dispose());
    controller.setDimension(overworld!, null, {
      centerX: -768,
      centerZ: -768,
      pxPerBlock: 1,
    });
    await controller.waitUntilIdle();

    const tile = controller.getActiveTileCache()?.get('-2,-2');
    let fullSlot = -1;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (tile?.meta.isFullStatus(slot)) {
        fullSlot = slot;
        break;
      }
    }
    expect(fullSlot).toBeGreaterThanOrEqual(0);
    const localCx = fullSlot % REGION_CHUNKS_SIDE;
    const localCz = Math.floor(fullSlot / REGION_CHUNKS_SIDE);
    const cx = -2 * REGION_CHUNKS_SIDE + localCx;
    const cz = -2 * REGION_CHUNKS_SIDE + localCz;
    const center = chunkCenterWorld(-2, -2, fullSlot);
    const screen = worldToScreen(
      controller.getCamera(),
      center.wx,
      center.wz,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    const rect = canvas.getBoundingClientRect();

    controller.setTool('square');
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        button: 0,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        button: 0,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    expect(selection.isSelected('minecraft:overworld', cx, cz)).toBe(true);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 2,
        button: 0,
        altKey: true,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 2,
        button: 0,
        altKey: true,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    expect(selection.isSelected('minecraft:overworld', cx, cz)).toBe(false);

    const beforeCam = controller.getCamera();
    controller.setSpacePan(true);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 3,
        button: 0,
        clientX: rect.left + 100,
        clientY: rect.top + 100,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 3,
        button: 0,
        clientX: rect.left + 140,
        clientY: rect.top + 120,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 3,
        button: 0,
        clientX: rect.left + 140,
        clientY: rect.top + 120,
      }),
    );
    controller.setSpacePan(false);
    expect(controller.getCamera().centerX).toBeLessThan(beforeCam.centerX);

    controller.setCamera({ centerX: -768, centerZ: -768, pxPerBlock: 1 });
    await controller.waitUntilIdle();
    controller.setTool('circle');
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 4,
        button: 0,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 4,
        button: 0,
        clientX: rect.left + screen.x + CHUNK_WIDTH,
        clientY: rect.top + screen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 4,
        button: 0,
        clientX: rect.left + screen.x + CHUNK_WIDTH,
        clientY: rect.top + screen.y,
      }),
    );
    expect(selection.isSelected('minecraft:overworld', cx, cz)).toBe(true);
    expect(selection.undo()).toBe(true);
    expect(selection.isSelected('minecraft:overworld', cx, cz)).toBe(false);

    controller.setTool('brush');
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 5,
        button: 0,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 5,
        button: 0,
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );
    expect(selection.isSelected('minecraft:overworld', cx, cz)).toBe(true);

    const metas = await controller.ensureDimensionMeta();
    expect(metas.size).toBe(2);
    expect(metas.has('-1,1')).toBe(true);
    expect(metas.has('-2,-2')).toBe(true);
  });

  it('handles 0-byte empty .mca regions and stops progress callbacks cleanly on corrupt regions', async () => {
    const [levelBuf, rNeg2Buf, rNeg1Buf] = await Promise.all([
      fetchFixtureBytes(FIXTURE_LEVEL_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL),
    ]);
    const emptyOverworld = createDimensionListing('minecraft:overworld', [
      { rx: -2, rz: -2 },
      { rx: -9, rz: 0 },
    ]);
    const emptySource = new MemoryWorldSource(
      new Uint8Array(levelBuf),
      [emptyOverworld],
      new Map([
        ['minecraft:overworld:-2,-2', new Uint8Array(rNeg2Buf)],
        ['minecraft:overworld:-9,0', new Uint8Array(0)],
      ]),
    );

    const canvas = createCanvas();
    const pool = createPool(2);
    const controller = new MapController(canvas, emptySource, pool);
    cleanups.push(() => controller.dispose());
    controller.setDimension(emptyOverworld, null, { centerX: 5000, centerZ: 5000, pxPerBlock: 1 });

    const metas = await controller.ensureDimensionMeta();
    expect(metas.size).toBe(2);
    const emptyMeta = metas.get('-9,0')!;
    let emptyExists = 0;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (emptyMeta.exists(slot)) emptyExists += 1;
    }
    expect(emptyExists).toBe(0);

    const corruptOverworld = createDimensionListing('minecraft:overworld', [
      { rx: 0, rz: 0 },
      { rx: -2, rz: -2 },
      { rx: -1, rz: 1 },
    ]);
    const corruptSource = new MemoryWorldSource(
      new Uint8Array(levelBuf),
      [corruptOverworld],
      new Map([
        ['minecraft:overworld:0,0', new Uint8Array([1, 2, 3, 4])],
        ['minecraft:overworld:-2,-2', new Uint8Array(rNeg2Buf)],
        ['minecraft:overworld:-1,1', new Uint8Array(rNeg1Buf)],
      ]),
    );
    const corruptController = new MapController(canvas, corruptSource, pool);
    cleanups.push(() => corruptController.dispose());
    corruptController.setDimension(corruptOverworld, null, {
      centerX: 5000,
      centerZ: 5000,
      pxPerBlock: 1,
    });

    let settled = false;
    let progressAfterSettle = 0;
    await expect(
      corruptController.ensureDimensionMeta(() => {
        if (settled) {
          progressAfterSettle += 1;
        }
      }),
    ).rejects.toThrow(/Region r\.0\.0\.mca:.*Anvil header/i);
    settled = true;

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(progressAfterSettle).toBe(0);
  });

  it('zooms around viewport center, resets zoom, and notifies onCameraChange', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = new MemoryWorldSource(new Uint8Array(0), [], new Map());
    const seenZooms: number[] = [];
    const controller = new MapController(canvas, source, pool, {
      onCameraChange: (camera) => {
        seenZooms.push(camera.pxPerBlock);
      },
    });
    cleanups.push(() => controller.dispose());

    controller.setCamera({ centerX: 100, centerZ: -50, pxPerBlock: 0.5 });
    controller.zoomBy(2);
    expect(controller.getCamera().pxPerBlock).toBeCloseTo(1, 5);
    expect(controller.getCamera().centerX).toBeCloseTo(100, 5);
    expect(controller.getCamera().centerZ).toBeCloseTo(-50, 5);

    controller.zoomBy(1.5);
    expect(controller.getCamera().pxPerBlock).toBeCloseTo(1.5, 5);

    controller.resetZoom();
    expect(controller.getCamera().pxPerBlock).toBe(1);
    expect(seenZooms).toEqual([0.5, 1, 1.5, 1]);
  });

  it('fills chunk-wise circle preview beyond the legacy 4096-chunk radius', async () => {
    const canvas = createCanvas();
    const pool = createPool();
    const source = new MemoryWorldSource(new Uint8Array(0), [], new Map());
    const selection = new SelectionStore();
    const controller = new MapController(canvas, source, pool, { selection });
    cleanups.push(() => controller.dispose());

    const dim = createDimensionListing('minecraft:overworld', [{ rx: 0, rz: 0 }]);
    controller.setDimension(dim, null, { centerX: 0, centerZ: 0, pxPerBlock: 0.25 });
    controller.setTool('circle');
    await controller.waitUntilIdle();

    const rect = canvas.getBoundingClientRect();
    const centerScreen = worldToScreen(controller.getCamera(), 8, 8, VIEWPORT_SIZE, VIEWPORT_SIZE);
    const edgeScreen = worldToScreen(
      controller.getCamera(),
      48 * CHUNK_WIDTH + 8,
      8,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 10,
        button: 0,
        clientX: rect.left + centerScreen.x,
        clientY: rect.top + centerScreen.y,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 10,
        button: 0,
        clientX: rect.left + edgeScreen.x,
        clientY: rect.top + edgeScreen.y,
      }),
    );
    await controller.waitUntilIdle();

    const insideScreen = worldToScreen(
      controller.getCamera(),
      20 * CHUNK_WIDTH + 8,
      15 * CHUNK_WIDTH + 8,
      VIEWPORT_SIZE,
      VIEWPORT_SIZE,
    );
    const pixel = readCssPixel(canvas, insideScreen.x, insideScreen.y);
    expect(pixel[0]).toBeGreaterThan(BG_RGB[0] + 15);
    expect(pixel[1]).toBeLessThan(pixel[0]);

    controller.cancelActiveDrag();
  });
});

function chunkCenterWorld(rx: number, rz: number, slot: number): { wx: number; wz: number } {
  const localCx = slot % REGION_CHUNKS_SIDE;
  const localCz = Math.floor(slot / REGION_CHUNKS_SIDE);
  return {
    wx: rx * REGION_BLOCKS + localCx * CHUNK_WIDTH + CHUNK_WIDTH / 2,
    wz: rz * REGION_BLOCKS + localCz * CHUNK_WIDTH + CHUNK_WIDTH / 2,
  };
}
