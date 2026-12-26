import {
  type CompareOp,
  type FilterCriteria,
  type FilterStatus,
  type NumericClause,
  hasActiveFilter,
} from '../edit/filter';
import type { MaskCombineMode } from '../edit/selectionStore';

const COMPARE_OPS: readonly CompareOp[] = ['<', '<=', '>', '>='];
const MS_PER_SECOND = 1000;

export interface FilterPanelProps {
  readonly criteria: FilterCriteria;
  readonly mode: MaskCombineMode;
  readonly busy: boolean;
  readonly onCriteriaChange: (next: FilterCriteria) => void;
  readonly onModeChange: (mode: MaskCombineMode) => void;
  readonly onApply: () => void;
  readonly onClose: () => void;
}

export function FilterPanel({
  criteria,
  mode,
  busy,
  onCriteriaChange,
  onModeChange,
  onApply,
  onClose,
}: FilterPanelProps) {
  const canApply = !busy && hasActiveFilter(criteria);

  return (
    <section className="filter-panel" aria-label="Chunk filter">
      <div className="filter-header">
        <span>Filter Chunks</span>
        <button type="button" className="btn-dismiss" aria-label="Close filter" onClick={onClose}>
          ×
        </button>
      </div>

      <NumericRow
        label="Inhabited"
        unit="s"
        clause={criteria.inhabited}
        min={0}
        onChange={(inhabited) => onCriteriaChange({ ...criteria, inhabited })}
      />
      <NumericRow
        label="DataVersion"
        clause={criteria.dataVersion}
        min={0}
        onChange={(dataVersion) => onCriteriaChange({ ...criteria, dataVersion })}
      />
      <NumericRow
        label="Size"
        unit="KiB"
        clause={criteria.byteSize}
        min={0}
        onChange={(byteSize) => onCriteriaChange({ ...criteria, byteSize })}
      />

      <div className="filter-row">
        <label className="filter-check">
          <input
            type="checkbox"
            checked={criteria.lastUpdate.enabled}
            onChange={(event) => {
              const enabled = event.target.checked;
              const value =
                enabled && criteria.lastUpdate.value === 0
                  ? Math.floor(Date.now() / MS_PER_SECOND)
                  : criteria.lastUpdate.value;
              onCriteriaChange({
                ...criteria,
                lastUpdate: { ...criteria.lastUpdate, enabled, value },
              });
            }}
          />
          <span>Updated</span>
        </label>
        <OpSelect
          ariaLabel="Updated operator"
          value={criteria.lastUpdate.op}
          disabled={!criteria.lastUpdate.enabled}
          onChange={(op) =>
            onCriteriaChange({ ...criteria, lastUpdate: { ...criteria.lastUpdate, op } })
          }
        />
        <input
          type="datetime-local"
          className="tool-input filter-date"
          aria-label="Updated timestamp"
          disabled={!criteria.lastUpdate.enabled}
          value={unixToLocalInput(criteria.lastUpdate.value)}
          onChange={(event) => {
            const parsed = localInputToUnix(event.target.value);
            if (parsed !== null) {
              onCriteriaChange({
                ...criteria,
                lastUpdate: { ...criteria.lastUpdate, value: parsed },
              });
            }
          }}
        />
      </div>

      <div className="filter-row">
        <span className="filter-label">Status</span>
        <select
          className="tool-input"
          aria-label="Chunk status filter"
          value={criteria.status}
          onChange={(event) =>
            onCriteriaChange({ ...criteria, status: event.target.value as FilterStatus })
          }
        >
          <option value="any">Any</option>
          <option value="full">Full only</option>
          <option value="partial">Partial only</option>
        </select>
      </div>

      <div className="filter-footer">
        <select
          className="tool-input"
          aria-label="Filter combine mode"
          value={mode}
          onChange={(event) => onModeChange(event.target.value as MaskCombineMode)}
        >
          <option value="replace">Replace</option>
          <option value="add">Add</option>
          <option value="subtract">Subtract</option>
          <option value="intersect">Intersect</option>
        </select>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canApply}
          onClick={onApply}
        >
          {busy ? 'Scanning…' : 'Apply'}
        </button>
      </div>
    </section>
  );
}

interface NumericRowProps {
  readonly label: string;
  readonly unit?: string;
  readonly clause: NumericClause;
  readonly min?: number;
  readonly onChange: (next: NumericClause) => void;
}

function NumericRow({ label, unit, clause, min, onChange }: NumericRowProps) {
  return (
    <div className="filter-row">
      <label className="filter-check">
        <input
          type="checkbox"
          checked={clause.enabled}
          onChange={(event) => onChange({ ...clause, enabled: event.target.checked })}
        />
        <span>{label}</span>
      </label>
      <OpSelect
        ariaLabel={`${label} operator`}
        value={clause.op}
        disabled={!clause.enabled}
        onChange={(op) => onChange({ ...clause, op })}
      />
      <input
        type="number"
        className="tool-input filter-num"
        aria-label={`${label} value`}
        min={min}
        disabled={!clause.enabled}
        value={clause.value}
        onChange={(event) => {
          const value = Number.parseFloat(event.target.value);
          if (!Number.isNaN(value)) {
            onChange({ ...clause, value });
          }
        }}
      />
      {unit && <span className="filter-unit">{unit}</span>}
    </div>
  );
}

interface OpSelectProps {
  readonly ariaLabel: string;
  readonly value: CompareOp;
  readonly disabled: boolean;
  readonly onChange: (op: CompareOp) => void;
}

function OpSelect({ ariaLabel, value, disabled, onChange }: OpSelectProps) {
  return (
    <select
      className="tool-input"
      aria-label={ariaLabel}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as CompareOp)}
    >
      {COMPARE_OPS.map((op) => (
        <option key={op} value={op}>
          {op}
        </option>
      ))}
    </select>
  );
}

function unixToLocalInput(unixSeconds: number): string {
  if (unixSeconds <= 0) {
    return '';
  }
  const date = new Date(unixSeconds * MS_PER_SECOND);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToUnix(value: string): number | null {
  if (!value) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : Math.floor(ms / MS_PER_SECOND);
}
