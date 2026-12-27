import type { LevelInfo } from '../world/types';

export type CompactRegionOutcome = 'unchanged' | 'delete_file' | 'write';
export type RegionRenderMode = 'top_down' | 'nether_auto' | 'max_y:64';
export type NetherViewMode = 'auto' | 'roof' | 'y64';

export const NETHER_DIMENSION_ID = 'minecraft:the_nether';

export function resolveRenderMode(
  dimensionId: string,
  netherView: NetherViewMode,
): RegionRenderMode {
  if (dimensionId !== NETHER_DIMENSION_ID) {
    return 'top_down';
  }
  switch (netherView) {
    case 'auto':
      return 'nether_auto';
    case 'roof':
      return 'top_down';
    case 'y64':
      return 'max_y:64';
  }
}

export type WorkerRequest =
  | {
      readonly kind: 'parseLevel';
      readonly id: number;
      readonly bytes: ArrayBuffer;
    }
  | {
      readonly kind: 'renderRegion';
      readonly id: number;
      readonly bytes: ArrayBuffer;
      readonly wantFull: boolean;
      readonly mode: RegionRenderMode;
    }
  | {
      readonly kind: 'scanRegionMeta';
      readonly id: number;
      readonly bytes: ArrayBuffer;
    }
  | {
      readonly kind: 'compactRegion';
      readonly id: number;
      readonly bytes: ArrayBuffer;
      readonly deleteMask: Uint8Array;
    };

export type WorkerResponse =
  | {
      readonly kind: 'parseLevelOk';
      readonly id: number;
      readonly info: LevelInfo;
    }
  | {
      readonly kind: 'renderRegionOk';
      readonly id: number;
      readonly lodBitmap: ImageBitmap;
      readonly fullBitmap: ImageBitmap | null;
      readonly metaBuffer: ArrayBuffer;
    }
  | {
      readonly kind: 'scanRegionMetaOk';
      readonly id: number;
      readonly metaBuffer: ArrayBuffer;
    }
  | {
      readonly kind: 'compactRegionOk';
      readonly id: number;
      readonly outcome: CompactRegionOutcome;
      readonly bytes: ArrayBuffer | null;
      readonly deletedChunks: number;
      readonly reclaimedBytes: number;
    }
  | {
      readonly kind: 'error';
      readonly id: number;
      readonly message: string;
    };
