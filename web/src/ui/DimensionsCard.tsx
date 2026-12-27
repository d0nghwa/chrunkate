import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { NETHER_DIMENSION_ID, type NetherViewMode } from '@/workers/protocol';
import type { DimensionListing } from '@/world/types';
import { Icon, type IconName } from './Icon';
import { formatDimensionLabel } from './format';

const NETHER_VIEW_OPTIONS: readonly {
  readonly value: NetherViewMode;
  readonly label: string;
  readonly tooltipTitle: string;
  readonly tooltipDescription: string;
}[] = [
  {
    value: 'auto',
    label: 'Auto',
    tooltipTitle: 'Auto Slice',
    tooltipDescription:
      'Shows roof builds (Y ≥ 128) and skips bare bedrock ceiling to reveal the cavern below.',
  },
  {
    value: 'roof',
    label: 'Roof',
    tooltipTitle: 'Nether Roof',
    tooltipDescription: 'Switch to The Nether and view top-down from Y = 255 (bedrock roof).',
  },
  {
    value: 'y64',
    label: 'Y ≤ 64',
    tooltipTitle: 'Cavern Slice (Y ≤ 64)',
    tooltipDescription: 'View Nether terrain below Y = 64, hiding upper netherrack ceilings.',
  },
];

const DIMENSION_ICONS: Readonly<Record<string, IconName>> = {
  'minecraft:overworld': 'public',
  'minecraft:the_nether': 'local_fire_department',
  'minecraft:the_end': 'dark_mode',
};

export interface DimensionsCardProps {
  readonly dimensions: readonly DimensionListing[];
  readonly activeDimensionId: string | null;
  readonly netherView: NetherViewMode;
  readonly disabled: boolean;
  readonly onSelectDimension: (dimensionId: string) => void;
  readonly onSelectNetherView: (view: NetherViewMode) => void;
}

export function DimensionsCard({
  dimensions,
  activeDimensionId,
  netherView,
  disabled,
  onSelectDimension,
  onSelectNetherView,
}: DimensionsCardProps) {
  if (dimensions.length === 0) {
    return null;
  }

  const shortcutHint = dimensions.length > 1 ? `1–${dimensions.length}` : '1';
  const isNetherActive = activeDimensionId === NETHER_DIMENSION_ID;

  return (
    <aside
      aria-label="Dimension layers"
      className="absolute top-[var(--hud-inset)] right-[var(--hud-inset)] z-20 flex w-56 flex-col gap-1 rounded-lg border border-border-outer bg-surface-hud/95 p-1.5 shadow-hud backdrop-blur-sm"
    >
      <div className="flex items-center justify-between px-1.5 py-0.5">
        <span className="inline-flex items-center gap-1.5 text-label-sm text-fg-muted">
          <Icon name="layers" className="size-4" />
          Dimensions
        </span>
        <span className="font-mono text-mono-sm text-fg-muted tabular-nums">{shortcutHint}</span>
      </div>
      <Separator decorative />

      <nav aria-label="Dimensions" className="flex flex-col gap-1">
        {dimensions.map((dim) => {
          const active = dim.id === activeDimensionId;
          const icon = DIMENSION_ICONS[dim.id] ?? 'layers';
          return (
            <div key={dim.id} className="flex flex-col gap-1">
              <Button
                variant="tool"
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onSelectDimension(dim.id)}
                className="h-auto w-full justify-between gap-2 px-1.5 py-1.5 text-label-sm"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  <Icon name={icon} />
                  <span className="truncate">{formatDimensionLabel(dim.id)}</span>
                </span>
                <span
                  className={cn(
                    'rounded-sm px-1.5 py-0.5 font-mono text-mono-sm tabular-nums leading-none',
                    active ? 'bg-primary-chip text-primary-fg' : 'bg-surface-raised text-fg-muted',
                  )}
                >
                  {dim.regions.size}
                </span>
              </Button>

              {dim.id === NETHER_DIMENSION_ID && (
                <div
                  role="group"
                  aria-label="Nether slice"
                  className={cn(
                    'ml-2 grid grid-cols-3 gap-0.5 rounded-md bg-surface-well p-0.5 transition-opacity motion-safe:duration-[var(--duration-state-change)]',
                    isNetherActive
                      ? 'opacity-100'
                      : 'opacity-55 hover:opacity-100 focus-within:opacity-100',
                  )}
                >
                  {NETHER_VIEW_OPTIONS.map((option) => {
                    const sliceActive = isNetherActive && netherView === option.value;
                    return (
                      <Tooltip key={option.value}>
                        <TooltipTrigger asChild>
                          <Button
                            variant="tool"
                            size="tool"
                            aria-pressed={sliceActive}
                            disabled={disabled}
                            onClick={() => onSelectNetherView(option.value)}
                            className="min-w-0 px-1 py-1 text-label-sm"
                          >
                            {option.label}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="bottom"
                          align="end"
                          title={option.tooltipTitle}
                          description={option.tooltipDescription}
                        />
                      </Tooltip>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
