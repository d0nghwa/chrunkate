import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Icon } from './Icon';

export interface ZoomControlsProps {
  readonly zoomPercent: number;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onResetZoom: () => void;
}

export function ZoomControls({
  zoomPercent,
  onZoomOut,
  onZoomIn,
  onResetZoom,
}: ZoomControlsProps) {
  return (
    <div
      role="group"
      aria-label="Map zoom"
      className="absolute right-[var(--hud-inset)] bottom-[var(--hud-inset)] z-20 flex items-center gap-1 rounded-lg border border-border-outer bg-surface-hud/95 p-1 shadow-hud backdrop-blur-sm"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="iconGhost" size="iconSm" aria-label="Zoom out" onClick={onZoomOut}>
            <Icon name="remove" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" title="Zoom Out" />
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            aria-label={`Reset zoom to 100% (currently ${zoomPercent}%)`}
            onClick={onResetZoom}
            className="h-7 min-w-[52px] px-2 py-0 font-mono text-mono-md text-fg tabular-nums"
          >
            {zoomPercent}%
          </Button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          align="center"
          title="Reset Zoom"
          description="Set view scale back to 100% (1 px per block)."
        />
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="iconGhost" size="iconSm" aria-label="Zoom in" onClick={onZoomIn}>
            <Icon name="add" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" title="Zoom In" />
      </Tooltip>
    </div>
  );
}
