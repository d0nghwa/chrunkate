import { type VariantProps, cva } from 'class-variance-authority';
import { Slot as SlotPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center border-0 select-none whitespace-nowrap cursor-pointer',
    'rounded-md font-sans transition-[color,background-color,opacity] motion-safe:duration-[var(--duration-state-change)] motion-safe:ease-[var(--ease-state-change)]',
    'disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-fg text-label-lg hover:opacity-90',
        secondary: 'bg-surface-raised text-fg text-label-lg hover:bg-surface-hover',
        destructive:
          'bg-prune text-prune-fg text-label-lg hover:opacity-90 focus-visible:outline-accent-crimson',
        ghost: 'bg-transparent text-fg-muted text-label-lg hover:bg-surface-raised hover:text-fg',
        tool: [
          'bg-transparent text-fg-muted text-label-sm hover:bg-surface-raised hover:text-fg',
          'aria-pressed:bg-primary aria-pressed:text-primary-fg aria-pressed:hover:bg-primary aria-pressed:hover:opacity-95',
          'data-[state=on]:bg-primary data-[state=on]:text-primary-fg data-[state=on]:hover:bg-primary data-[state=on]:hover:opacity-95',
          'data-[active=true]:bg-primary data-[active=true]:text-primary-fg data-[active=true]:hover:bg-primary data-[active=true]:hover:opacity-95',
        ].join(' '),
        action: 'bg-transparent text-fg text-label-sm hover:bg-surface-raised',
        icon: 'bg-surface-raised text-fg hover:bg-surface-hover',
        iconGhost: 'bg-transparent text-fg-muted hover:bg-surface-raised hover:text-fg',
        pruneToggle: [
          'bg-transparent text-fg-muted text-label-sm hover:bg-surface-raised hover:text-fg',
          'aria-pressed:bg-prune aria-pressed:text-prune-fg aria-pressed:hover:bg-prune aria-pressed:hover:opacity-95',
          'data-[state=on]:bg-prune data-[state=on]:text-prune-fg data-[state=on]:hover:bg-prune data-[state=on]:hover:opacity-95',
          'focus-visible:outline-accent-crimson',
        ].join(' '),
      },
      size: {
        default: 'h-9 gap-2 px-3 py-2',
        compact: 'h-8 gap-1.5 px-3 py-1.5',
        tool: 'min-h-7 min-w-7 gap-1 px-1.5 py-1',
        subpill: 'min-h-7 gap-1 px-3 py-1',
        icon: 'size-9',
        iconSm: 'size-7',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends ComponentPropsWithoutRef<'button'>,
    VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type = 'button',
  ...props
}: ButtonProps) {
  const Comp = asChild ? SlotPrimitive.Root : 'button';
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export interface KeycapProps {
  readonly children: string;
  readonly active?: boolean;
  readonly className?: string;
}

export function Keycap({ children, active = false, className }: KeycapProps) {
  return (
    <kbd
      className={cn(
        'inline-flex min-w-[18px] items-center justify-center rounded-sm border-0 px-1 py-0.5 font-mono text-mono-sm tabular-nums leading-none',
        active ? 'bg-primary-chip text-primary-fg' : 'bg-surface-well text-fg-muted',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
