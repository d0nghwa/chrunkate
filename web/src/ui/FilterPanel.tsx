import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { PopoverContent } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  type CompareOp,
  type FilterCriteria,
  type NumericClause,
  hasActiveFilter,
} from '@/edit/filter';
import type { MaskCombineMode } from '@/edit/selectionStore';
import { Icon } from './Icon';

const STANDARD_OPS: readonly CompareOp[] = ['<', '<=', '>', '>='];
const DATA_VERSION_OPS: readonly CompareOp[] = ['<', '<=', '=', '>', '>='];
const UPDATED_OPS: readonly CompareOp[] = ['<', '>'];
const MS_PER_SECOND = 1000;

export interface FilterPanelProps {
  readonly criteria: FilterCriteria;
  readonly busy: boolean;
  readonly onCriteriaChange: (next: FilterCriteria) => void;
  readonly onReset: () => void;
  readonly onApply: (mode: Extract<MaskCombineMode, 'add' | 'subtract'>) => void;
  readonly onClose: () => void;
}

export function FilterPanel({
  criteria,
  busy,
  onCriteriaChange,
  onReset,
  onApply,
  onClose,
}: FilterPanelProps) {
  const canApply = !busy && hasActiveFilter(criteria);
  const updatedCheckId = useId();
  const updatedInputId = useId();
  const unfinishedId = useId();
  const unfinishedChecked = criteria.status === 'partial';

  return (
    <PopoverContent align="center" side="bottom" sideOffset={12} className="w-[456px] p-4">
      <section aria-label="Chunk filter" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-title-md text-fg">Filter Chunks</h2>
          <Button variant="iconGhost" size="iconSm" aria-label="Close filter" onClick={onClose}>
            <Icon name="close" />
          </Button>
        </div>

        <div className="flex flex-col gap-2">
          <NumericRow
            label="Inhabited"
            unit="s"
            ops={STANDARD_OPS}
            clause={criteria.inhabited}
            min={0}
            tooltipTitle="Inhabited Time"
            tooltipDescription="Cumulative time players spent near this chunk (20 ticks = 1s). Low values usually mean unexplored or fly-over terrain."
            onChange={(inhabited) => onCriteriaChange({ ...criteria, inhabited })}
          />
          <NumericRow
            label="DataVersion"
            ops={DATA_VERSION_OPS}
            clause={criteria.dataVersion}
            min={0}
            tooltipTitle="DataVersion"
            tooltipDescription="Minecraft world save format integer stored in each chunk. Useful for pruning old-version terrain before upgrading."
            onChange={(dataVersion) => onCriteriaChange({ ...criteria, dataVersion })}
          />
          <NumericRow
            label="Size"
            unit="KiB"
            ops={STANDARD_OPS}
            clause={criteria.byteSize}
            min={0}
            onChange={(byteSize) => onCriteriaChange({ ...criteria, byteSize })}
          />

          <div className="grid grid-cols-[120px_58px_1fr_28px] items-center gap-2">
            <label
              htmlFor={updatedCheckId}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 text-body-md',
                criteria.lastUpdate.enabled ? 'text-fg' : 'text-fg-muted',
              )}
            >
              <Checkbox
                id={updatedCheckId}
                checked={criteria.lastUpdate.enabled}
                onCheckedChange={(checked) => {
                  const enabled = checked === true;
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
              ops={UPDATED_OPS}
              value={criteria.lastUpdate.op}
              disabled={!criteria.lastUpdate.enabled}
              onChange={(op) =>
                onCriteriaChange({ ...criteria, lastUpdate: { ...criteria.lastUpdate, op } })
              }
            />
            <Input
              id={updatedInputId}
              type="datetime-local"
              aria-label="Updated timestamp"
              disabled={!criteria.lastUpdate.enabled}
              value={unixToLocalInput(criteria.lastUpdate.value)}
              className="col-span-2 text-mono-sm tracking-normal"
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

          <div className="flex items-center pt-1">
            <label
              htmlFor={unfinishedId}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 text-body-md',
                unfinishedChecked ? 'text-fg' : 'text-fg-muted',
              )}
            >
              <Checkbox
                id={unfinishedId}
                checked={unfinishedChecked}
                onCheckedChange={(checked) =>
                  onCriteriaChange({ ...criteria, status: checked === true ? 'partial' : 'any' })
                }
              />
              <TooltipLabel
                label="Unfinished chunks only"
                tooltipTitle="Unfinished Chunks"
                tooltipDescription="Minecraft pre-generates unfinished border chunks outside render distance. Pruning them safely clears unseen scaffolding without touching explored terrain."
              />
            </label>
          </div>
        </div>

        <Separator decorative />

        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="compact" disabled={busy} onClick={onReset}>
            Reset
          </Button>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="compact"
                  disabled={!canApply}
                  onClick={() => onApply('subtract')}
                >
                  <Icon name="shield" />
                  <span>Keep</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="end"
                title="Keep Matching"
                description="Removes matching chunks from your current prune list so they are preserved on export."
              />
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="destructive"
                  size="compact"
                  disabled={!canApply}
                  onClick={() => onApply('add')}
                >
                  <Icon name="delete_sweep" />
                  <span>{busy ? 'Scanning…' : 'Prune'}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="end"
                title="Prune Matching"
                description="Adds matching chunks to your prune list for deletion on export."
              />
            </Tooltip>
          </div>
        </div>
      </section>
    </PopoverContent>
  );
}

interface NumericRowProps {
  readonly label: string;
  readonly unit?: string;
  readonly ops: readonly CompareOp[];
  readonly clause: NumericClause;
  readonly min?: number;
  readonly tooltipTitle?: string;
  readonly tooltipDescription?: string;
  readonly onChange: (next: NumericClause) => void;
}

function NumericRow({
  label,
  unit,
  ops,
  clause,
  min,
  tooltipTitle,
  tooltipDescription,
  onChange,
}: NumericRowProps) {
  const checkId = useId();
  return (
    <div className="grid grid-cols-[120px_58px_1fr_28px] items-center gap-2">
      <label
        htmlFor={checkId}
        className={cn(
          'inline-flex cursor-pointer items-center gap-2 text-body-md',
          clause.enabled ? 'text-fg' : 'text-fg-muted',
        )}
      >
        <Checkbox
          id={checkId}
          checked={clause.enabled}
          onCheckedChange={(checked) => onChange({ ...clause, enabled: checked === true })}
        />
        {tooltipTitle && tooltipDescription ? (
          <TooltipLabel
            label={label}
            tooltipTitle={tooltipTitle}
            tooltipDescription={tooltipDescription}
          />
        ) : (
          <span>{label}</span>
        )}
      </label>

      <OpSelect
        ariaLabel={`${label} operator`}
        ops={ops}
        value={clause.op}
        disabled={!clause.enabled}
        onChange={(op) => onChange({ ...clause, op })}
      />

      <Input
        type="number"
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

      <span className="font-mono text-mono-sm text-fg-muted" aria-hidden={!unit}>
        {unit ?? ''}
      </span>
    </div>
  );
}

interface TooltipLabelProps {
  readonly label: string;
  readonly tooltipTitle: string;
  readonly tooltipDescription: string;
}

function TooltipLabel({ label, tooltipTitle, tooltipDescription }: TooltipLabelProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="cursor-help rounded-sm underline decoration-dotted decoration-outline-strong underline-offset-4"
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="left"
        align="center"
        title={tooltipTitle}
        description={tooltipDescription}
      />
    </Tooltip>
  );
}

interface OpSelectProps {
  readonly ariaLabel: string;
  readonly ops: readonly CompareOp[];
  readonly value: CompareOp;
  readonly disabled: boolean;
  readonly onChange: (op: CompareOp) => void;
}

function OpSelect({ ariaLabel, ops, value, disabled, onChange }: OpSelectProps) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as CompareOp)}
    >
      <SelectTrigger aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ops.map((op) => (
          <SelectItem key={op} value={op}>
            {op}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
