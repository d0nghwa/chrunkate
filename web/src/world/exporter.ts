import type { SelectionStore } from '../edit/selectionStore';
import type { CompactRegionResult, WorkerPool } from '../workers/pool';
import { ZipWriterClient } from '../workers/zipWriter';
import { type ExportFileEntry, type WorldSource, regionKey } from './types';

const MCA_LAYER_PATTERN =
  /^dimensions\/([^/]+)\/([^/]+)\/(region|entities|poi)\/r\.(-?\d+)\.(-?\d+)\.mca$/;
const MCC_LAYER_PATTERN =
  /^dimensions\/([^/]+)\/([^/]+)\/(region|entities|poi)\/c\.(-?\d+)\.(-?\d+)\.mcc$/;
const SESSION_LOCK_PATH = 'session.lock';
const EXPORT_SUFFIX = '-chrunkated';
const FALLBACK_FOLDER_NAME = 'world';
const DEFAULT_OPFS_STAGING_FILE = 'chrunkate-export.zip';
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;

export type FileExportAction =
  | { readonly kind: 'copy' }
  | { readonly kind: 'omit' }
  | {
      readonly kind: 'compact';
      readonly mask: Uint8Array;
      readonly countsTowardChunkTotal: boolean;
    };

export interface ExportProgress {
  readonly completed: number;
  readonly total: number;
}

export interface ExportSummary {
  readonly fileName: string;
  readonly filesWritten: number;
  readonly filesCompacted: number;
  readonly filesRemoved: number;
  readonly chunksDeleted: number;
  readonly reclaimedBytes: number;
  readonly archiveBytes: number;
}

export interface ExportZipResult {
  readonly file: File;
  readonly fileName: string;
  readonly summary: ExportSummary;
}

export interface ExportWorldOptions {
  readonly source: WorldSource;
  readonly pool: WorkerPool;
  readonly selection: SelectionStore;
  readonly levelName: string;
  readonly opfsFileName?: string;
  readonly onProgress?: (progress: ExportProgress) => void;
}

interface ExportJob {
  readonly entry: ExportFileEntry;
  readonly zipPath: string;
  readonly mask: Uint8Array | null;
  readonly countsTowardChunkTotal: boolean;
}

type PreparedJob =
  | { readonly kind: 'blob'; readonly zipPath: string; readonly blob: Blob }
  | {
      readonly kind: 'compacted';
      readonly job: ExportJob;
      readonly result: CompactRegionResult;
    };

export function supportsOpfsExport(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function'
  );
}

export function sanitizeFolderBaseName(levelName: string): string {
  const cleaned = levelName.replace(INVALID_FILENAME_CHARS, '_').trim().replace(/\.+$/, '');
  return cleaned.length > 0 ? cleaned : FALLBACK_FOLDER_NAME;
}

export function classifyExportFile(
  relativePath: string,
  selection: SelectionStore,
): FileExportAction {
  if (relativePath === SESSION_LOCK_PATH) {
    return { kind: 'omit' };
  }
  const mcaMatch = MCA_LAYER_PATTERN.exec(relativePath);
  if (mcaMatch) {
    const dimId = `${mcaMatch[1]!}:${mcaMatch[2]!}`;
    const layer = mcaMatch[3]!;
    const rx = Number.parseInt(mcaMatch[4]!, 10);
    const rz = Number.parseInt(mcaMatch[5]!, 10);
    const mask = selection.getMask(dimId, regionKey(rx, rz));
    if (!mask) {
      return { kind: 'copy' };
    }
    return {
      kind: 'compact',
      mask,
      countsTowardChunkTotal: layer === 'region',
    };
  }
  const mccMatch = MCC_LAYER_PATTERN.exec(relativePath);
  if (mccMatch) {
    const dimId = `${mccMatch[1]!}:${mccMatch[2]!}`;
    const cx = Number.parseInt(mccMatch[4]!, 10);
    const cz = Number.parseInt(mccMatch[5]!, 10);
    return selection.isSelected(dimId, cx, cz) ? { kind: 'omit' } : { kind: 'copy' };
  }
  return { kind: 'copy' };
}

export async function exportWorldToOpfsZip({
  source,
  pool,
  selection,
  levelName,
  opfsFileName = DEFAULT_OPFS_STAGING_FILE,
  onProgress,
}: ExportWorldOptions): Promise<ExportZipResult> {
  if (!supportsOpfsExport()) {
    throw new Error('Browser does not support OPFS storage required for streaming export');
  }
  const entries = source.listExportFiles();
  if (entries.length === 0) {
    throw new Error('No source files available to export');
  }

  const folderName = `${sanitizeFolderBaseName(levelName)}${EXPORT_SUFFIX}`;
  const fileName = `${folderName}.zip`;
  const jobs: ExportJob[] = [];
  let filesRemoved = 0;
  let reclaimedBytes = 0;

  for (const entry of entries) {
    const action = classifyExportFile(entry.relativePath, selection);
    if (action.kind === 'omit') {
      if (entry.relativePath !== SESSION_LOCK_PATH) {
        filesRemoved += 1;
        reclaimedBytes += entry.file.size;
      }
      continue;
    }
    jobs.push({
      entry,
      zipPath: `${folderName}/${entry.relativePath}`,
      mask: action.kind === 'compact' ? action.mask : null,
      countsTowardChunkTotal: action.kind === 'compact' ? action.countsTowardChunkTotal : false,
    });
  }

  const writer = new ZipWriterClient();
  const inFlight: Promise<PreparedJob>[] = [];
  let nextIndex = 0;
  let completed = 0;
  let filesWritten = 0;
  let filesCompacted = 0;
  let chunksDeleted = 0;

  const enqueueNext = (): void => {
    while (inFlight.length < pool.size && nextIndex < jobs.length) {
      const job = jobs[nextIndex++]!;
      inFlight.push(prepareExportJob(job, pool));
    }
  };

  try {
    await writer.begin(opfsFileName);
    onProgress?.({ completed: 0, total: jobs.length });
    enqueueNext();

    while (inFlight.length > 0) {
      const prepared = await inFlight.shift()!;
      enqueueNext();

      if (prepared.kind === 'blob') {
        await writer.addBlob(prepared.zipPath, prepared.blob);
        filesWritten += 1;
      } else {
        const { job, result } = prepared;
        switch (result.outcome) {
          case 'unchanged':
            await writer.addBlob(job.zipPath, job.entry.file);
            filesWritten += 1;
            break;
          case 'write':
            await writer.addBytes(job.zipPath, result.bytes!);
            filesWritten += 1;
            filesCompacted += 1;
            reclaimedBytes += result.reclaimedBytes;
            if (job.countsTowardChunkTotal) {
              chunksDeleted += result.deletedChunks;
            }
            break;
          case 'delete_file':
            filesRemoved += 1;
            reclaimedBytes += result.reclaimedBytes;
            if (job.countsTowardChunkTotal) {
              chunksDeleted += result.deletedChunks;
            }
            break;
        }
      }

      completed += 1;
      onProgress?.({ completed, total: jobs.length });
    }

    const archiveBytes = await writer.finish();
    const opfsRoot = await navigator.storage.getDirectory();
    const handle = await opfsRoot.getFileHandle(opfsFileName, { create: false });
    const file = await handle.getFile();

    return {
      file,
      fileName,
      summary: {
        fileName,
        filesWritten,
        filesCompacted,
        filesRemoved,
        chunksDeleted,
        reclaimedBytes,
        archiveBytes,
      },
    };
  } catch (err) {
    await Promise.allSettled(inFlight);
    await writer.abort();
    throw err;
  } finally {
    writer.terminate();
  }
}

export function triggerFileDownload(
  file: File,
  fileName: string,
  previousObjectUrl: string | null,
): string {
  if (previousObjectUrl) {
    URL.revokeObjectURL(previousObjectUrl);
  }
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return url;
}

async function prepareExportJob(job: ExportJob, pool: WorkerPool): Promise<PreparedJob> {
  if (job.mask === null) {
    return { kind: 'blob', zipPath: job.zipPath, blob: job.entry.file };
  }
  try {
    const buffer = await job.entry.file.arrayBuffer();
    const result = await pool.compactRegion(buffer, job.mask);
    return { kind: 'compacted', job, result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Export failed for ${job.entry.relativePath}: ${message}`);
  }
}
