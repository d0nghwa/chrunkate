import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';
import { Keycap } from './button';

const TOOLTIP_DELAY_MS = 200;
const TOOLTIP_SKIP_DELAY_MS = 300;
const TOOLTIP_SIDE_OFFSET = 8;
const TOOLTIP_COLLISION_PADDING = 10;

export function TooltipProvider({
  delayDuration = TOOLTIP_DELAY_MS,
  skipDelayDuration = TOOLTIP_SKIP_DELAY_MS,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      skipDelayDuration={skipDelayDuration}
      {...props}
    />
  );
}

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export interface TooltipContentProps
  extends ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> {
  readonly title: string;
  readonly shortcut?: string | undefined;
  readonly description?: string | undefined;
}

export function TooltipContent({
  className,
  sideOffset = TOOLTIP_SIDE_OFFSET,
  collisionPadding = TOOLTIP_COLLISION_PADDING,
  title,
  shortcut,
  description,
  children,
  ...props
}: TooltipContentProps) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        data-hud-animated=""
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-50 flex w-64 flex-col gap-1 rounded-lg border border-border-outer bg-surface-hud p-3 text-fg shadow-hud',
          className,
        )}
        {...props}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-lg text-fg">{title}</span>
          {shortcut && <Keycap className="px-1.5">{shortcut}</Keycap>}
        </div>
        {description && <p className="m-0 text-body-sm text-fg-muted text-pretty">{description}</p>}
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}
