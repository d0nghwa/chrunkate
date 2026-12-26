const TICKS_PER_SECOND = 20;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const KIB_BYTES = 1024;
const MIB_BYTES = KIB_BYTES * KIB_BYTES;
const MS_PER_SECOND = 1000;

const KNOWN_DIMENSIONS: Readonly<Record<string, string>> = {
  'minecraft:overworld': 'Overworld',
  'minecraft:the_nether': 'The Nether',
  'minecraft:the_end': 'The End',
};

export function formatDimensionLabel(dimensionId: string): string {
  const known = KNOWN_DIMENSIONS[dimensionId];
  if (known) {
    return known;
  }
  return dimensionId.startsWith('minecraft:') ? dimensionId.slice('minecraft:'.length) : dimensionId;
}

export function formatTicks(ticks: number): string {
  const totalSeconds = Math.floor(Math.max(0, ticks) / TICKS_PER_SECOND);
  if (totalSeconds < SECONDS_PER_MINUTE) {
    return `${totalSeconds}s`;
  }
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

export function formatBytes(bytes: number): string {
  if (bytes < KIB_BYTES) {
    return `${bytes} B`;
  }
  if (bytes < MIB_BYTES) {
    return `${(bytes / KIB_BYTES).toFixed(1)} KiB`;
  }
  return `${(bytes / MIB_BYTES).toFixed(2)} MiB`;
}

export function formatUnixSeconds(unixSeconds: number): string {
  if (unixSeconds <= 0) {
    return '—';
  }
  const date = new Date(unixSeconds * MS_PER_SECOND);
  const year = date.getUTCFullYear();
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hour = pad2(date.getUTCHours());
  const minute = pad2(date.getUTCMinutes());
  return `${year}-${month}-${day} ${hour}:${minute} UTC`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}
