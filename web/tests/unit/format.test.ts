import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDimensionLabel,
  formatTicks,
  formatUnixSeconds,
} from '../../src/ui/format';

describe('UI formatters', () => {
  it('formats known and custom dimension ids', () => {
    expect(formatDimensionLabel('minecraft:overworld')).toBe('Overworld');
    expect(formatDimensionLabel('minecraft:the_nether')).toBe('The Nether');
    expect(formatDimensionLabel('minecraft:the_end')).toBe('The End');
    expect(formatDimensionLabel('minecraft:custom_void')).toBe('custom_void');
    expect(formatDimensionLabel('mymod:aether')).toBe('mymod:aether');
  });

  it('formats inhabited ticks into concise durations', () => {
    expect(formatTicks(0)).toBe('0s');
    expect(formatTicks(19)).toBe('0s');
    expect(formatTicks(900)).toBe('45s');
    expect(formatTicks(1200)).toBe('1m');
    expect(formatTicks(15000)).toBe('12m 30s');
    expect(formatTicks(72000)).toBe('1h');
    expect(formatTicks(117000 * 2)).toBe('3h 15m');
  });

  it('formats byte sizes and UTC timestamps', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(4096)).toBe('4.0 KiB');
    expect(formatBytes(1024 * 1024 * 2.5)).toBe('2.50 MiB');

    expect(formatUnixSeconds(0)).toBe('—');
    expect(formatUnixSeconds(1704067200)).toBe('2024-01-01 00:00 UTC');
  });
});
