import { Popover as PopoverPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

const POPOVER_SIDE_OFFSET = 8;
const POPOVER_COLLISION_PADDING = 12;

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
  className,
  align = 'center',
  sideOffset = POPOVER_SIDE_OFFSET,
  collisionPadding = POPOVER_COLLISION_PADDING,
  ...props
}: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        data-hud-animated=""
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-40 rounded-xl border border-border-outer bg-surface-hud/95 p-4 text-fg shadow-hud backdrop-blur-sm',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
