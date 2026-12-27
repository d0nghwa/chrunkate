import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

export function ToggleGroup({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      className={cn('inline-flex items-center gap-0.5', className)}
      {...props}
    />
  );
}

export interface ToggleGroupItemProps
  extends ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> {
  readonly variant?: 'tool' | 'pruneToggle';
  readonly size?: 'tool' | 'subpill';
}

export function ToggleGroupItem({
  className,
  variant = 'tool',
  size = 'tool',
  ...props
}: ToggleGroupItemProps) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
