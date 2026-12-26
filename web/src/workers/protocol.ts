import type { LevelInfo } from '../world/types';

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
    }
  | {
      readonly kind: 'scanRegionMeta';
      readonly id: number;
      readonly bytes: ArrayBuffer;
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
      readonly kind: 'error';
      readonly id: number;
      readonly message: string;
    };
