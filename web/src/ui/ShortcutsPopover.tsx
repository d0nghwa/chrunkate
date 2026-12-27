import { useState } from 'react';
import { Button, Keycap } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Icon } from './Icon';

interface ShortcutSection {
  readonly heading: string;
  readonly items: readonly { readonly label: string; readonly keys: string }[];
}

const SHORTCUT_SECTIONS: readonly ShortcutSection[] = [
  {
    heading: 'Tools & Panels',
    items: [
      { label: 'Pan / Square / Circle / Brush', keys: 'V · R · C · B' },
      { label: 'Toggle Filter panel', keys: 'F' },
      { label: 'Cancel drag or close panel', keys: 'Esc' },
    ],
  },
  {
    heading: 'Selection & History',
    items: [
      { label: 'Invert selection', keys: 'I' },
      { label: 'Undo / Redo', keys: 'Ctrl+Z · Ctrl+Y' },
      { label: 'Toggle Prune / Keep mode', keys: 'X' },
    ],
  },
  {
    heading: 'Navigation & Dimensions',
    items: [
      { label: 'Switch dimension layer', keys: '1 · 2 · 3' },
      { label: 'Temporary pan', keys: 'Space + Drag' },
      { label: 'Keyboard shortcuts', keys: '?' },
    ],
  },
];

export interface ShortcutsPopoverProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function ShortcutsPopover({ open, onOpenChange }: ShortcutsPopoverProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip
        open={!open && tooltipOpen}
        onOpenChange={(next) => setTooltipOpen(open ? false : next)}
      >
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="iconGhost"
              size="icon"
              aria-label="Keyboard shortcuts"
              className={open ? 'bg-surface-raised text-fg' : ''}
            >
              <Icon name="keyboard" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="end"
          title="Keyboard Shortcuts"
          shortcut="?"
          description="View all map navigation, masking, and dimension shortcuts."
        />
      </Tooltip>

      <PopoverContent align="end" side="bottom" aria-label="Keyboard and pointer shortcuts" className="w-96">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-title-md text-fg">Keyboard &amp; Pointer Shortcuts</h2>
            <Button
              variant="iconGhost"
              size="iconSm"
              aria-label="Close keyboard shortcuts"
              onClick={() => onOpenChange(false)}
            >
              <Icon name="close" />
            </Button>
          </div>

          {SHORTCUT_SECTIONS.map((section) => (
            <div key={section.heading} className="flex flex-col gap-2">
              <Separator decorative />
              <h3 className="m-0 text-label-sm text-fg-muted">{section.heading}</h3>
              <dl className="m-0 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
                {section.items.map((item) => (
                  <div key={item.label} className="contents">
                    <dt className="text-body-sm text-fg">{item.label}</dt>
                    <dd className="m-0 justify-self-end">
                      <Keycap className="px-1.5 py-0.5">{item.keys}</Keycap>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
