import type { ExportProgress, ExportSummary } from '../world/exporter';
import type { DimensionListing, LevelInfo } from '../world/types';
import { formatBytes, formatDimensionLabel } from './format';

export interface TopBarProps {
  readonly opening: boolean;
  readonly levelInfo: LevelInfo | null;
  readonly dimensions: readonly DimensionListing[];
  readonly activeDimensionId: string | null;
  readonly totalSelectedCount: number;
  readonly canExport: boolean;
  readonly exportBusy: boolean;
  readonly exportProgress: ExportProgress | null;
  readonly exportSummary: ExportSummary | null;
  readonly error: string | null;
  readonly onOpenWorld: () => void;
  readonly onSelectDimension: (dimensionId: string) => void;
  readonly onExport: () => void;
  readonly onDismissExportSummary: () => void;
  readonly onDismissError: () => void;
}

export function TopBar({
  opening,
  levelInfo,
  dimensions,
  activeDimensionId,
  totalSelectedCount,
  canExport,
  exportBusy,
  exportProgress,
  exportSummary,
  error,
  onOpenWorld,
  onSelectDimension,
  onExport,
  onDismissExportSummary,
  onDismissError,
}: TopBarProps) {
  const exportDisabled = exportBusy || !canExport || totalSelectedCount === 0;
  const exportTitle = !canExport
    ? 'Streaming export requires OPFS support in this browser'
    : totalSelectedCount === 0
      ? 'Select chunks to truncate before exporting'
      : `Download pruned world .zip (${totalSelectedCount.toLocaleString('en-US')} chunks selected)`;

  return (
    <header className="top-bar">
      <div className="top-bar-group">
        <button
          type="button"
          className="btn btn-primary"
          disabled={opening || exportBusy}
          onClick={onOpenWorld}
        >
          {opening ? 'Opening…' : 'Open World'}
        </button>

        {levelInfo && (
          <div className="world-meta" data-testid="world-meta">
            <span className="world-name">{levelInfo.levelName}</span>
            <span className="world-version">{levelInfo.versionName}</span>
          </div>
        )}
      </div>

      {dimensions.length > 0 && (
        <nav className="dimension-tabs" aria-label="Dimensions">
          {dimensions.map((dim) => {
            const active = dim.id === activeDimensionId;
            return (
              <button
                key={dim.id}
                type="button"
                className={active ? 'btn btn-tab active' : 'btn btn-tab'}
                aria-pressed={active}
                disabled={exportBusy}
                onClick={() => onSelectDimension(dim.id)}
              >
                {formatDimensionLabel(dim.id)}
                <span className="tab-count">{dim.regions.size}</span>
              </button>
            );
          })}
        </nav>
      )}

      {levelInfo && (
        <button
          type="button"
          className="btn"
          disabled={exportDisabled}
          title={exportTitle}
          onClick={onExport}
        >
          {exportProgress
            ? `Exporting ${exportProgress.completed}/${exportProgress.total}…`
            : 'Export .zip'}
        </button>
      )}

      {exportSummary && !error && (
        <div className="status-banner" role="status" data-testid="export-summary">
          <span className="status-text">{formatExportSummary(exportSummary)}</span>
          <button
            type="button"
            className="btn-dismiss"
            aria-label="Dismiss export status"
            onClick={onDismissExportSummary}
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="error-banner" role="alert">
          <span className="error-text">{error}</span>
          <button
            type="button"
            className="btn-dismiss"
            aria-label="Dismiss error"
            onClick={onDismissError}
          >
            ×
          </button>
        </div>
      )}
    </header>
  );
}

function formatExportSummary(summary: ExportSummary): string {
  const parts = [
    `${summary.chunksDeleted.toLocaleString('en-US')} chunks deleted`,
    `${formatBytes(Math.max(0, summary.reclaimedBytes))} reclaimed`,
  ];
  if (summary.filesRemoved > 0) {
    parts.push(`${summary.filesRemoved} ${summary.filesRemoved === 1 ? 'file' : 'files'} removed`);
  }
  return `Exported ${summary.fileName}: ${parts.join(', ')}`;
}
