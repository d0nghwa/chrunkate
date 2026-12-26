import { describe, expect, it } from 'vitest';
import {
  type CameraState,
  MAX_PX_PER_BLOCK,
  MIN_PX_PER_BLOCK,
  blockToChunk,
  blockToRegion,
  fitBoundsCamera,
  panCamera,
  screenToWorld,
  visibleRegionBounds,
  worldToScreen,
  zoomCameraAt,
} from '../../src/map/camera';

describe('camera math', () => {
  it('maps positive and negative block coordinates using floor semantics', () => {
    expect(blockToChunk(0)).toBe(0);
    expect(blockToChunk(15)).toBe(0);
    expect(blockToChunk(16)).toBe(1);
    expect(blockToChunk(-1)).toBe(-1);
    expect(blockToChunk(-16)).toBe(-1);
    expect(blockToChunk(-17)).toBe(-2);

    expect(blockToRegion(0)).toBe(0);
    expect(blockToRegion(511)).toBe(0);
    expect(blockToRegion(512)).toBe(1);
    expect(blockToRegion(-1)).toBe(-1);
    expect(blockToRegion(-512)).toBe(-1);
    expect(blockToRegion(-513)).toBe(-2);
  });

  it('round-trips world and screen coordinates', () => {
    const cam: CameraState = { centerX: -250, centerZ: 410, pxPerBlock: 2.5 };
    const screen = worldToScreen(cam, 123, -88, 1200, 800);
    const world = screenToWorld(cam, screen.x, screen.y, 1200, 800);
    expect(world.wx).toBeCloseTo(123, 8);
    expect(world.wz).toBeCloseTo(-88, 8);
  });

  it('preserves the world coordinate under the cursor when zooming', () => {
    const cam: CameraState = { centerX: 100, centerZ: -200, pxPerBlock: 0.5 };
    const cursorX = 320;
    const cursorY = 610;
    const width = 1000;
    const height = 800;

    const before = screenToWorld(cam, cursorX, cursorY, width, height);
    const zoomed = zoomCameraAt(cam, 3.2, cursorX, cursorY, width, height);
    const after = screenToWorld(zoomed, cursorX, cursorY, width, height);

    expect(zoomed.pxPerBlock).toBeCloseTo(1.6, 8);
    expect(after.wx).toBeCloseTo(before.wx, 8);
    expect(after.wz).toBeCloseTo(before.wz, 8);
  });

  it('clamps zoom to min and max bounds', () => {
    const cam: CameraState = { centerX: 0, centerZ: 0, pxPerBlock: 1 };
    const minZoom = zoomCameraAt(cam, 0.0001, 50, 50, 100, 100);
    const maxZoom = zoomCameraAt(cam, 1000, 50, 50, 100, 100);
    expect(minZoom.pxPerBlock).toBe(MIN_PX_PER_BLOCK);
    expect(maxZoom.pxPerBlock).toBe(MAX_PX_PER_BLOCK);
  });

  it('pans opposite to pointer screen delta', () => {
    const cam: CameraState = { centerX: 10, centerZ: 20, pxPerBlock: 2 };
    const panned = panCamera(cam, 40, -20);
    expect(panned.centerX).toBe(-10);
    expect(panned.centerZ).toBe(30);
    expect(panned.pxPerBlock).toBe(2);
  });

  it('computes visible region bounds and optional prefetch margin', () => {
    const cam: CameraState = { centerX: 0, centerZ: 0, pxPerBlock: 1 };
    const exact = visibleRegionBounds(cam, 100, 100);
    expect(exact).toEqual({ minRx: -1, maxRx: 0, minRz: -1, maxRz: 0 });

    const expanded = visibleRegionBounds(cam, 100, 100, 1);
    expect(expanded).toEqual({ minRx: -2, maxRx: 1, minRz: -2, maxRz: 1 });
  });

  it('fits region bounds centered in the viewport', () => {
    const cam = fitBoundsCamera({ minRx: -2, maxRx: -1, minRz: -2, maxRz: 1 }, 1000, 1000);
    expect(cam.centerX).toBe(-512);
    expect(cam.centerZ).toBe(0);
    expect(cam.pxPerBlock).toBeCloseTo((1000 * 0.9) / (4 * 512), 8);
  });
});
