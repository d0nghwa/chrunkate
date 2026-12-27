import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, ...props }: ComponentPropsWithoutRef<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        'h-7 w-full min-w-0 rounded-md border-0 bg-surface-well px-2 py-1 font-mono text-mono-md text-fg tabular-nums',
        'placeholder:text-fg-muted',
        'disabled:cursor-not-allowed disabled:text-fg-muted disabled:opacity-70',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
        className,
      )}
      {...props}
    />
  );
}
