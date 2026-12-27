import { type KeyboardEvent, useId, useRef, useState } from 'react';
import { Button, Keycap } from '@/components/ui/button';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { FilterCriteria } from '@/edit/filter';
import type { MaskCombineMode, SelectMode } from '@/edit/selectionStore';
import type { MapTool } from '@/map/controller';
import { FilterPanel } from './FilterPanel';
import { Icon, type IconName } from './Icon';

const MIN_BRUSH_RADIUS = 1;
const MAX_BRUSH_RADIUS = 16;

interface ToolDef {
  readonly id: MapTool;
  readonly label: string;
  readonly icon: IconName;
  readonly shortcut: string;
  readonly tooltipTitle: string;
  readonly tooltipDescription: string;
}

const PAN_TOOL: ToolDef = {
  id: 'pan',
  label: 'Pan',
  icon: 'pan_tool',
  shortcut: 'V',
  tooltipTitle: 'Pan Camera',
  tooltipDescription:
    'Drag to move across the map without altering your prune mask. Also works anytime with Space+Drag.',
};

const MASK_TOOLS: readonly ToolDef[] = [
  {
    id: 'square',
    label: 'Square',
    icon: 'crop_square',
    shortcut: 'R',
    tooltipTitle: 'Square Marquee',
    tooltipDescription: 'Drag a rectangular region to mark chunks for Prune or Keep.',
  },
  {
    id: 'circle',
    label: 'Circle',
    icon: 'radio_button_unchecked',
    shortcut: 'C',
    tooltipTitle: 'Circle Marquee',
    tooltipDescription: 'Drag from center to radius to mark circular chunk areas.',
  },
  {
    id: 'brush',
    label: 'Brush',
    icon: 'brush',
    shortcut: 'B',
    tooltipTitle: 'Freehand Brush',
    tooltipDescription: 'Paint chunks freehand with an adjustable chunk radius.',
  },
];

export interface ScanProgress {
  readonly scanned: number;
  readonly total: number;
}

export interface ToolBarProps {
  readonly tool: MapTool;
  readonly selectMode: SelectMode;
  readonly brushRadius: number;
  readonly selectedCount: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly filterOpen: boolean;
  readonly filterCriteria: FilterCriteria;
  readonly scanProgress: ScanProgress | null;
  readonly onToolChange: (tool: MapTool) => void;
  readonly onSelectModeChange: (mode: SelectMode) => void;
  readonly onBrushRadiusChange: (radius: number) => void;
  readonly onInvert: () => void;
  readonly onClear: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onFilterOpenChange: (open: boolean) => void;
  readonly onFilterCriteriaChange: (next: FilterCriteria) => void;
  readonly onFilterReset: () => void;
  readonly onFilterApply: (mode: Extract<MaskCombineMode, 'add' | 'subtract'>) => void;
}

export function ToolBar({
  tool,
  selectMode,
  brushRadius,
  selectedCount,
  canUndo,
  canRedo,
  filterOpen,
  filterCriteria,
  scanProgress,
  onToolChange,
  onSelectModeChange,
  onBrushRadiusChange,
  onInvert,
  onClear,
  onUndo,
  onRedo,
  onFilterOpenChange,
  onFilterCriteriaChange,
  onFilterReset,
  onFilterApply,
}: ToolBarProps) {
  const busy = scanProgress !== null;
  const showSubPill = !filterOpen && tool !== 'pan';
  const brushRangeId = useId();
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [rovingIndex, setRovingIndex] = useState(0);
  const [filterTooltipOpen, setFilterTooltipOpen] = useState(false);
  const supportsFocusGroup =
    typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;

  const handleToolbarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (supportsFocusGroup) {
      return;
    }
    const container = toolbarRef.current;
    if (!container) {
      return;
    }
    const items = Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-toolbar-item]'));
    if (items.length === 0) {
      return;
    }
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) {
      return;
    }
    const rtl = getComputedStyle(container).direction === 'rtl';
    let next = -1;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + (rtl ? -1 : 1) + items.length) % items.length;
        break;
      case 'ArrowLeft':
        next = (current + (rtl ? 1 : -1) + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setRovingIndex(next);
    items[next]?.focus();
  };

  const tabIndexProps = (index: number): { tabIndex?: number } =>
    supportsFocusGroup ? {} : { tabIndex: index === rovingIndex ? 0 : -1 };

  const updateRoving = (index: number) => {
    if (!supportsFocusGroup) {
      setRovingIndex(index);
    }
  };

  const clearDisabled = busy || selectedCount === 0;
  const focusGroupAttr = { focusgroup: 'toolbar wrap' } as Record<string, string>;

  return (
    <div className="pointer-events-none absolute top-[var(--hud-inset)] left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-[var(--hud-gap)]">
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Editing tools"
        onKeyDown={handleToolbarKeyDown}
        className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-border-outer bg-surface-hud/95 p-1 shadow-hud backdrop-blur-sm whitespace-nowrap"
        {...focusGroupAttr}
      >
        <div role="group" aria-label="History" className="inline-flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="iconGhost"
                size="iconSm"
                data-toolbar-item=""
                {...tabIndexProps(0)}
                aria-label="Undo"
                aria-disabled={!canUndo}
                onFocus={() => updateRoving(0)}
                onClick={() => {
                  if (canUndo) onUndo();
                }}
              >
                <Icon name="undo" />
              </Button>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              title="Undo"
              shortcut="Ctrl+Z"
              description="Revert the last mask edit or filter operation."
            />
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="iconGhost"
                size="iconSm"
                data-toolbar-item=""
                {...tabIndexProps(1)}
                aria-label="Redo"
                aria-disabled={!canRedo}
                onFocus={() => updateRoving(1)}
                onClick={() => {
                  if (canRedo) onRedo();
                }}
              >
                <Icon name="redo" />
              </Button>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              title="Redo"
              shortcut="Ctrl+Y"
              description="Reapply the last undone mask edit."
            />
          </Tooltip>
        </div>

        <Separator orientation="vertical" decorative />

        <div role="group" aria-label="Camera navigation" className="inline-flex items-center">
          <ToolButton
            entry={PAN_TOOL}
            active={!filterOpen && tool === 'pan'}
            {...tabIndexProps(2)}
            onFocus={() => updateRoving(2)}
            onSelect={onToolChange}
          />
        </div>

        <Separator orientation="vertical" decorative />

        <div role="group" aria-label="Masking and filter" className="inline-flex items-center gap-0.5">
          {MASK_TOOLS.map((entry, offset) => {
            const idx = 3 + offset;
            return (
              <ToolButton
                key={entry.id}
                entry={entry}
                active={!filterOpen && tool === entry.id}
                {...tabIndexProps(idx)}
                onFocus={() => updateRoving(idx)}
                onSelect={onToolChange}
              />
            );
          })}

          <Popover open={filterOpen} onOpenChange={onFilterOpenChange}>
            <Tooltip
              open={!filterOpen && filterTooltipOpen}
              onOpenChange={(next) => setFilterTooltipOpen(filterOpen ? false : next)}
            >
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    variant="tool"
                    size="tool"
                    data-toolbar-item=""
                    data-active={filterOpen ? 'true' : 'false'}
                    {...tabIndexProps(6)}
                    aria-label="Filter"
                    onFocus={() => updateRoving(6)}
                  >
                    <Icon name="filter_alt" />
                    <span>Filter</span>
                    <Keycap active={filterOpen}>F</Keycap>
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                title="Filter Chunks"
                shortcut="F"
                description="Query chunks by Inhabited time, DataVersion, Size, Updated date, or Status."
              />
            </Tooltip>

            <FilterPanel
              criteria={filterCriteria}
              busy={busy}
              onCriteriaChange={onFilterCriteriaChange}
              onReset={onFilterReset}
              onApply={onFilterApply}
              onClose={() => onFilterOpenChange(false)}
            />
          </Popover>
        </div>

        <Separator orientation="vertical" decorative />

        <div role="group" aria-label="Mask actions" className="inline-flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="action"
                size="tool"
                data-toolbar-item=""
                {...tabIndexProps(7)}
                aria-label="Invert"
                aria-disabled={busy}
                onFocus={() => updateRoving(7)}
                onClick={() => {
                  if (!busy) onInvert();
                }}
              >
                <Icon name="invert_colors" />
                <span>Invert</span>
                <Keycap>I</Keycap>
              </Button>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              title="Invert Mask"
              shortcut="I"
              description="Swap Prune and Keep across all loaded chunks in the active dimension."
            />
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="action"
                size="tool"
                data-toolbar-item=""
                {...tabIndexProps(8)}
                aria-label="Clear"
                aria-disabled={clearDisabled}
                onFocus={() => updateRoving(8)}
                onClick={() => {
                  if (!clearDisabled) onClear();
                }}
              >
                <Icon name="deselect" />
                <span>Clear</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              title="Clear Mask"
              description="Unmark all chunks in the active dimension so nothing is deleted."
            />
          </Tooltip>
        </div>
      </div>

      {showSubPill && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-border-outer bg-surface-hud/95 p-1 shadow-hud backdrop-blur-sm">
          <div role="group" aria-label="Mask paint mode" className="inline-flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="pruneToggle"
                  size="subpill"
                  aria-pressed={selectMode === 'add'}
                  onClick={() => onSelectModeChange('add')}
                >
                  <Icon name="delete_sweep" />
                  <span>Prune</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                title="Prune Mode"
                shortcut="X"
                description="Marks chunks for deletion when exporting .zip. Press X to toggle Prune / Keep."
              />
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="tool"
                  size="subpill"
                  aria-pressed={selectMode === 'remove'}
                  onClick={() => onSelectModeChange('remove')}
                >
                  <Icon name="shield" />
                  <span>Keep</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                title="Keep Mode"
                shortcut="X"
                description="Unmarks chunks so they stay preserved in the exported .zip. Press X to toggle Prune / Keep."
              />
            </Tooltip>

            <Keycap className="mx-0.5 px-1.5">X</Keycap>
          </div>

          {tool === 'brush' && (
            <>
              <Separator orientation="vertical" decorative />
              <div className="flex items-center gap-2 px-1.5">
                <label
                  htmlFor={brushRangeId}
                  className="font-mono text-mono-sm text-fg-muted"
                >
                  R
                </label>
                <input
                  id={brushRangeId}
                  type="range"
                  min={MIN_BRUSH_RADIUS}
                  max={MAX_BRUSH_RADIUS}
                  value={brushRadius}
                  aria-label="Brush radius"
                  className="h-1.5 w-20 cursor-pointer accent-primary"
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      const clamped = Math.max(MIN_BRUSH_RADIUS, Math.min(MAX_BRUSH_RADIUS, parsed));
                      onBrushRadiusChange(clamped);
                    }
                  }}
                />
                <span className="min-w-[26px] text-right font-mono text-mono-sm text-fg tabular-nums">
                  {brushRadius}c
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface ToolButtonProps {
  readonly entry: ToolDef;
  readonly active: boolean;
  readonly tabIndex?: number;
  readonly onFocus: () => void;
  readonly onSelect: (tool: MapTool) => void;
}

function ToolButton({ entry, active, tabIndex, onFocus, onSelect }: ToolButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="tool"
          size="tool"
          data-toolbar-item=""
          {...(tabIndex !== undefined ? { tabIndex } : {})}
          aria-pressed={active}
          aria-label={entry.label}
          onFocus={onFocus}
          onClick={() => onSelect(entry.id)}
        >
          <Icon name={entry.icon} />
          <span>{entry.label}</span>
          <Keycap active={active}>{entry.shortcut}</Keycap>
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        title={entry.tooltipTitle}
        shortcut={entry.shortcut}
        description={entry.tooltipDescription}
      />
    </Tooltip>
  );
}
