import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const CUSTOM_FONT_SIZES = [
  'headline-lg',
  'title-md',
  'body-md',
  'body-sm',
  'label-lg',
  'label-sm',
  'mono-md',
  'mono-sm',
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...CUSTOM_FONT_SIZES] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
