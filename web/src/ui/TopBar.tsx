import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ExportProgress, ExportSummary } from '@/world/exporter';
import type { LevelInfo } from '@/world/types';
import { GitHubIcon, Icon } from './Icon';
import { ShortcutsPopover } from './ShortcutsPopover';
import type { ScanProgress } from './ToolBar';
import { formatBytes } from './format';

const GITHUB_REPO_URL = 'https://github.com/d0nghwa/chrunkate';

export interface DimensionPruneCount {
  readonly id: string;
  readonly label: string;
  readonly count: number;
}

export interface TopBarProps {
  readonly opening: boolean;
  readonly levelInfo: LevelInfo | null;
  readonly worldSizeBytes: number;
  readonly totalSelectedCount: number;
  readonly dimensionCounts: readonly DimensionPruneCount[];
  readonly scanProgress: ScanProgress | null;
  readonly canExport: boolean;
  readonly exportBusy: boolean;
  readonly exportProgress: ExportProgress | null;
  readonly exportSummary: ExportSummary | null;
  readonly error: string | null;
  readonly shortcutsOpen: boolean;
  readonly onShortcutsOpenChange: (open: boolean) => void;
  readonly onOpenWorld: () => void;
  readonly onExport: () => void;
  readonly onDismissExportSummary: () => void;
  readonly onDismissError: () => void;
}

export function TopBar({
  opening,
  levelInfo,
  worldSizeBytes,
  totalSelectedCount,
  dimensionCounts,
  scanProgress,
  canExport,
  exportBusy,
  exportProgress,
  exportSummary,
  error,
  shortcutsOpen,
  onShortcutsOpenChange,
  onOpenWorld,
  onExport,
  onDismissExportSummary,
  onDismissError,
}: TopBarProps) {
  const exportDisabled = exportBusy || !canExport || totalSelectedCount === 0;
  const exportTooltipDescription = !canExport
    ? 'Streaming export requires OPFS support in this browser.'
    : totalSelectedCount === 0
      ? 'Mark chunks to prune before exporting.'
      : 'Creates a non-destructive .zip archive with pruned chunks removed. Your original world folder stays untouched.';
  const breakdown = dimensionCounts
    .map((entry) => `${entry.label}: ${entry.count.toLocaleString('en-US')}`)
    .join(' · ');

  return (
    <header
      className={cn(
        'relative z-30 flex h-[52px] shrink-0 items-center gap-4 border-b border-border-outer bg-surface-hud px-4 py-2',
        levelInfo ? 'justify-between' : 'justify-end',
      )}
    >
      {levelInfo && (
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="primary"
            disabled={opening || exportBusy}
            onClick={onOpenWorld}
          >
            <Icon name="folder_open" />
            <span>{opening ? 'Opening…' : 'Open World'}</span>
          </Button>

          <div className="flex min-w-0 items-center gap-2 px-1" data-testid="world-meta">
            <span className="truncate text-title-md text-fg">{levelInfo.levelName}</span>
            <span className="shrink-0 rounded-sm bg-surface-raised px-2 py-0.5 font-mono text-mono-sm text-fg-muted tabular-nums">
              {levelInfo.versionName} · {formatBytes(worldSizeBytes)}
            </span>
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-3">
        {levelInfo && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  tabIndex={0}
                  className="inline-flex cursor-default items-center gap-2 rounded-lg border-0 bg-surface-well px-3 py-1.5 font-mono text-mono-md text-fg tabular-nums"
                >
                  <span
                    role="status"
                    aria-label="Chunks marked to prune"
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      totalSelectedCount > 0 ? 'bg-prune-dot' : 'bg-outline-strong',
                    )}
                  />
                  <span data-testid="selection-count">
                    {scanProgress
                      ? `Scanning ${scanProgress.scanned}/${scanProgress.total}…`
                      : `${totalSelectedCount.toLocaleString('en-US')} to prune`}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="end"
                title="Chunks to Prune"
                description={breakdown ? `Total across all dimensions — ${breakdown}.` : undefined}
              />
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="inline-flex"
                  {...(exportDisabled ? { tabIndex: 0 } : {})}
                >
                  <Button variant="primary" disabled={exportDisabled} onClick={onExport}>
                    <Icon name="download" />
                    <span>
                      {exportProgress
                        ? `Exporting ${exportProgress.completed}/${exportProgress.total}…`
                        : 'Export .zip'}
                    </span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="end"
                title="Export pruned world (.zip)"
                description={exportTooltipDescription}
              />
            </Tooltip>

            <ShortcutsPopover open={shortcutsOpen} onOpenChange={onShortcutsOpenChange} />
          </>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="iconGhost" size="icon" asChild>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Chrunkate on GitHub"
              >
                <GitHubIcon />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent
            side="bottom"
            align="end"
            title="GitHub Repository"
            description="View source code and documentation on GitHub."
          />
        </Tooltip>
      </div>

      {(exportSummary || error) && (
        <div className="pointer-events-none absolute top-full left-4 z-40 mt-2 flex max-w-lg flex-col gap-2">
          {exportSummary && !error && (
            <div
              role="status"
              data-testid="export-summary"
              className="pointer-events-auto flex items-center gap-2 rounded-lg border border-border-outer bg-surface-hud/95 px-3 py-2 text-body-sm text-fg shadow-hud backdrop-blur-sm"
            >
              <span className="min-w-0 truncate">{formatExportSummary(exportSummary)}</span>
              <Button
                variant="iconGhost"
                size="iconSm"
                aria-label="Dismiss export status"
                onClick={onDismissExportSummary}
                className="size-6"
              >
                <Icon name="close" className="size-4" />
              </Button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="pointer-events-auto flex items-center gap-2 rounded-lg border border-error-accent/40 bg-error-bg px-3 py-2 text-body-sm text-error-fg shadow-hud"
            >
              <span className="min-w-0 break-words">{error}</span>
              <Button
                variant="iconGhost"
                size="iconSm"
                aria-label="Dismiss error"
                onClick={onDismissError}
                className="size-6 text-error-fg hover:bg-prune hover:text-prune-fg"
              >
                <Icon name="close" className="size-4" />
              </Button>
            </div>
          )}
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
