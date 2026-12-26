import type { SelectMode } from '../edit/selectionStore';
import type { MapTool } from '../map/controller';

const MIN_BRUSH_RADIUS = 1;
const MAX_BRUSH_RADIUS = 16;

const TOOLS: readonly { readonly id: MapTool; readonly label: string; readonly title: string }[] = [
  { id: 'pan', label: 'Pan', title: 'Pan (V or Space+drag)' },
  { id: 'square', label: 'Square', title: 'Square select (R)' },
  { id: 'circle', label: 'Circle', title: 'Circle select (C)' },
  { id: 'brush', label: 'Brush', title: 'Brush select (B)' },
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
  readonly scanProgress: ScanProgress | null;
  readonly onToolChange: (tool: MapTool) => void;
  readonly onSelectModeChange: (mode: SelectMode) => void;
  readonly onBrushRadiusChange: (radius: number) => void;
  readonly onInvert: () => void;
  readonly onClear: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleFilter: () => void;
}

export function ToolBar({
  tool,
  selectMode,
  brushRadius,
  selectedCount,
  canUndo,
  canRedo,
  filterOpen,
  scanProgress,
  onToolChange,
  onSelectModeChange,
  onBrushRadiusChange,
  onInvert,
  onClear,
  onUndo,
  onRedo,
  onToggleFilter,
}: ToolBarProps) {
  const busy = scanProgress !== null;

  return (
    <div className="tool-bar" role="toolbar" aria-label="Editing tools">
      {TOOLS.map((entry) => {
        const active = tool === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            className={active ? 'btn btn-tab active' : 'btn btn-tab'}
            aria-pressed={active}
            title={entry.title}
            onClick={() => onToolChange(entry.id)}
          >
            {entry.label}
          </button>
        );
      })}

      {tool !== 'pan' && (
        <>
          <span className="tool-sep" />
          <button
            type="button"
            className={selectMode === 'add' ? 'btn btn-tab active' : 'btn btn-tab'}
            aria-pressed={selectMode === 'add'}
            title="Add to selection"
            onClick={() => onSelectModeChange('add')}
          >
            Add
          </button>
          <button
            type="button"
            className={selectMode === 'remove' ? 'btn btn-tab active' : 'btn btn-tab'}
            aria-pressed={selectMode === 'remove'}
            title="Remove from selection (or hold Alt)"
            onClick={() => onSelectModeChange('remove')}
          >
            Remove
          </button>
        </>
      )}

      {tool === 'brush' && (
        <label className="tool-field" title="Brush radius in chunks">
          <span>R</span>
          <input
            type="number"
            className="tool-input tool-input-xs"
            min={MIN_BRUSH_RADIUS}
            max={MAX_BRUSH_RADIUS}
            value={brushRadius}
            aria-label="Brush radius"
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10);
              if (!Number.isNaN(parsed)) {
                const clamped = Math.max(MIN_BRUSH_RADIUS, Math.min(MAX_BRUSH_RADIUS, parsed));
                onBrushRadiusChange(clamped);
              }
            }}
          />
        </label>
      )}

      <span className="tool-sep" />

      <button type="button" className="btn" disabled={busy} title="Invert selection (I)" onClick={onInvert}>
        Invert
      </button>
      <button
        type="button"
        className="btn"
        disabled={busy || selectedCount === 0}
        title="Clear selection"
        onClick={onClear}
      >
        Clear
      </button>
      <button type="button" className="btn" disabled={!canUndo} title="Undo (Ctrl+Z)" onClick={onUndo}>
        Undo
      </button>
      <button
        type="button"
        className="btn"
        disabled={!canRedo}
        title="Redo (Ctrl+Shift+Z)"
        onClick={onRedo}
      >
        Redo
      </button>

      <span className="tool-sep" />

      <button
        type="button"
        className={filterOpen ? 'btn btn-tab active' : 'btn btn-tab'}
        aria-pressed={filterOpen}
        title="Toggle chunk filter (F)"
        onClick={onToggleFilter}
      >
        Filter
      </button>

      <span className="tool-count" data-testid="selection-count">
        {scanProgress
          ? `Scanning ${scanProgress.scanned}/${scanProgress.total}…`
          : `${selectedCount.toLocaleString('en-US')} selected`}
      </span>
    </div>
  );
}
