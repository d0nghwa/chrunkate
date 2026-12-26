import { CHUNK_WIDTH, REGION_BLOCKS, type RegionBounds } from '../world/types';

export const MIN_PX_PER_BLOCK = 0.02;
export const MAX_PX_PER_BLOCK = 16;
export const DEFAULT_PX_PER_BLOCK = 0.5;
const FIT_PADDING_RATIO = 0.9;
const HALF = 0.5;

export interface CameraState {
  readonly centerX: number;
  readonly centerZ: number;
  readonly pxPerBlock: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface WorldPoint {
  readonly wx: number;
  readonly wz: number;
}

export function clampZoom(pxPerBlock: number): number {
  return Math.min(MAX_PX_PER_BLOCK, Math.max(MIN_PX_PER_BLOCK, pxPerBlock));
}

export function blockToChunk(block: number): number {
  return Math.floor(block / CHUNK_WIDTH);
}

export function blockToRegion(block: number): number {
  return Math.floor(block / REGION_BLOCKS);
}

export function worldToScreen(
  camera: CameraState,
  wx: number,
  wz: number,
  viewportWidth: number,
  viewportHeight: number,
): ScreenPoint {
  return {
    x: (wx - camera.centerX) * camera.pxPerBlock + viewportWidth * HALF,
    y: (wz - camera.centerZ) * camera.pxPerBlock + viewportHeight * HALF,
  };
}

export function screenToWorld(
  camera: CameraState,
  sx: number,
  sy: number,
  viewportWidth: number,
  viewportHeight: number,
): WorldPoint {
  return {
    wx: (sx - viewportWidth * HALF) / camera.pxPerBlock + camera.centerX,
    wz: (sy - viewportHeight * HALF) / camera.pxPerBlock + camera.centerZ,
  };
}

export function panCamera(
  camera: CameraState,
  deltaScreenX: number,
  deltaScreenY: number,
): CameraState {
  return {
    centerX: camera.centerX - deltaScreenX / camera.pxPerBlock,
    centerZ: camera.centerZ - deltaScreenY / camera.pxPerBlock,
    pxPerBlock: camera.pxPerBlock,
  };
}

export function zoomCameraAt(
  camera: CameraState,
  factor: number,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
): CameraState {
  const nextZoom = clampZoom(camera.pxPerBlock * factor);
  if (nextZoom === camera.pxPerBlock) {
    return camera;
  }
  const anchor = screenToWorld(camera, screenX, screenY, viewportWidth, viewportHeight);
  return {
    centerX: anchor.wx - (screenX - viewportWidth * HALF) / nextZoom,
    centerZ: anchor.wz - (screenY - viewportHeight * HALF) / nextZoom,
    pxPerBlock: nextZoom,
  };
}

export function visibleRegionBounds(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  marginRegions = 0,
): RegionBounds {
  const topLeft = screenToWorld(camera, 0, 0, viewportWidth, viewportHeight);
  const bottomRight = screenToWorld(
    camera,
    viewportWidth,
    viewportHeight,
    viewportWidth,
    viewportHeight,
  );
  return {
    minRx: blockToRegion(topLeft.wx) - marginRegions,
    maxRx: blockToRegion(bottomRight.wx) + marginRegions,
    minRz: blockToRegion(topLeft.wz) - marginRegions,
    maxRz: blockToRegion(bottomRight.wz) + marginRegions,
  };
}

export function fitBoundsCamera(
  bounds: RegionBounds,
  viewportWidth: number,
  viewportHeight: number,
): CameraState {
  const worldMinX = bounds.minRx * REGION_BLOCKS;
  const worldMaxX = (bounds.maxRx + 1) * REGION_BLOCKS;
  const worldMinZ = bounds.minRz * REGION_BLOCKS;
  const worldMaxZ = (bounds.maxRz + 1) * REGION_BLOCKS;

  const spanX = Math.max(REGION_BLOCKS, worldMaxX - worldMinX);
  const spanZ = Math.max(REGION_BLOCKS, worldMaxZ - worldMinZ);
  const scaleX = (viewportWidth * FIT_PADDING_RATIO) / spanX;
  const scaleZ = (viewportHeight * FIT_PADDING_RATIO) / spanZ;
  const pxPerBlock =
    viewportWidth > 0 && viewportHeight > 0
      ? clampZoom(Math.min(scaleX, scaleZ))
      : DEFAULT_PX_PER_BLOCK;

  return {
    centerX: (worldMinX + worldMaxX) * HALF,
    centerZ: (worldMinZ + worldMaxZ) * HALF,
    pxPerBlock,
  };
}
