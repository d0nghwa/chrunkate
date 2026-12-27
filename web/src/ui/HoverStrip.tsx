import type { RefObject } from 'react';
import { cn } from '@/lib/utils';
import type { HoverChunkData, HoverChunkInfo } from '@/map/controller';
import { formatBytes, formatTicks, formatUnixSeconds } from './format';

export interface HoverStripProps {
  readonly blockCoordsRef: RefObject<HTMLSpanElement | null>;
  readonly hover: HoverChunkInfo | null;
}

export function HoverStrip({ blockCoordsRef, hover }: HoverStripProps) {
  return (
    <footer
      data-testid="hover-strip"
      className="relative z-30 flex h-7 shrink-0 items-center justify-between gap-3 border-t border-border-outer bg-surface-hud px-3 font-mono text-mono-sm text-fg-muted tabular-nums"
    >
      <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
        <TelemetryItem label="Block">
          <span ref={blockCoordsRef} className="font-medium text-fg">
            —
          </span>
        </TelemetryItem>

        {hover && (
          <>
            <Pipe />
            <TelemetryItem label="Chunk">
              <strong className="font-medium text-fg">
                {hover.chunkX}, {hover.chunkZ}
              </strong>
            </TelemetryItem>
            <Pipe />
            <TelemetryItem label="Region">
              <strong className="font-medium text-fg">
                r.{hover.rx}.{hover.rz}.mca
              </strong>
            </TelemetryItem>
            <Pipe />
            {renderStatus(hover)}
          </>
        )}
      </div>

      <span className="shrink-0 whitespace-nowrap font-mono text-mono-sm text-fg-muted">
        X: Toggle Prune/Keep · Space+Drag: Pan
      </span>
    </footer>
  );
}

function TelemetryItem({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-fg-muted">{label}</span>
      {children}
    </span>
  );
}

function Pipe() {
  return (
    <span aria-hidden="true" className="text-border-outer">
      |
    </span>
  );
}

function renderStatus(hover: HoverChunkInfo) {
  switch (hover.status) {
    case 'absent-region':
      return <span className="text-fg-muted">No region</span>;
    case 'loading':
      return <span className="text-fg-muted">Loading…</span>;
    case 'error':
      return <span className="text-error-accent">{hover.error}</span>;
    case 'loaded':
      return renderChunkDetails(hover.chunk);
  }
}

function renderChunkDetails(chunk: HoverChunkData | null) {
  if (!chunk || !chunk.exists) {
    return <span className="text-fg-muted">Empty chunk</span>;
  }
  if (chunk.external) {
    return (
      <>
        <span className="rounded-sm bg-warn-bg px-1.5 py-0.5 text-warn-fg">External .mcc</span>
        <TelemetryItem label="Updated">
          <strong className="font-medium text-fg">{formatUnixSeconds(chunk.lastUpdate)}</strong>
        </TelemetryItem>
        <TelemetryItem label="Size">
          <strong className="font-medium text-fg">{formatBytes(chunk.byteSize)}</strong>
        </TelemetryItem>
      </>
    );
  }

  return (
    <>
      <span
        className={cn(
          'rounded-sm px-1.5 py-0.5',
          chunk.fullStatus ? 'bg-success-bg text-success-fg' : 'bg-surface-raised text-fg-muted',
        )}
      >
        {chunk.fullStatus ? 'Complete' : 'Unfinished'}
      </span>
      <TelemetryItem label="Inhabited">
        <strong className="font-medium text-fg">{formatTicks(chunk.inhabitedTicks)}</strong>
      </TelemetryItem>
      <TelemetryItem label="Updated">
        <strong className="font-medium text-fg">{formatUnixSeconds(chunk.lastUpdate)}</strong>
      </TelemetryItem>
      <TelemetryItem label="Size">
        <strong className="font-medium text-fg">{formatBytes(chunk.byteSize)}</strong>
      </TelemetryItem>
      <TelemetryItem label="DV">
        <strong className="font-medium text-fg">{chunk.dataVersion}</strong>
      </TelemetryItem>
    </>
  );
}
