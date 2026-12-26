import type { RefObject } from 'react';
import type { HoverChunkData, HoverChunkInfo } from '../map/controller';
import { formatBytes, formatTicks, formatUnixSeconds } from './format';

export interface HoverStripProps {
  readonly blockCoordsRef: RefObject<HTMLSpanElement | null>;
  readonly hover: HoverChunkInfo | null;
}

export function HoverStrip({ blockCoordsRef, hover }: HoverStripProps) {
  return (
    <footer className="hover-strip" data-testid="hover-strip">
      <span className="strip-item">
        <span className="strip-label">Block</span>
        <span ref={blockCoordsRef} className="strip-value">
          —
        </span>
      </span>

      {hover && (
        <>
          <span className="strip-sep" aria-hidden="true" />
          <span className="strip-item">
            <span className="strip-label">Chunk</span>
            <span className="strip-value">
              {hover.chunkX}, {hover.chunkZ}
            </span>
          </span>
          <span className="strip-item">
            <span className="strip-label">Region</span>
            <span className="strip-value">
              r.{hover.rx}.{hover.rz}.mca
            </span>
          </span>
          <span className="strip-sep" aria-hidden="true" />
          {renderStatus(hover)}
        </>
      )}
    </footer>
  );
}

function renderStatus(hover: HoverChunkInfo) {
  switch (hover.status) {
    case 'absent-region':
      return <span className="strip-muted">No region</span>;
    case 'loading':
      return <span className="strip-muted">Loading…</span>;
    case 'error':
      return <span className="strip-error">{hover.error}</span>;
    case 'loaded':
      return renderChunkDetails(hover.chunk);
  }
}

function renderChunkDetails(chunk: HoverChunkData | null) {
  if (!chunk || !chunk.exists) {
    return <span className="strip-muted">Empty chunk</span>;
  }
  if (chunk.external) {
    return (
      <>
        <span className="strip-badge warn">External .mcc</span>
        <span className="strip-item">
          <span className="strip-label">Updated</span>
          <span className="strip-value">{formatUnixSeconds(chunk.lastUpdate)}</span>
        </span>
        <span className="strip-item">
          <span className="strip-label">Size</span>
          <span className="strip-value">{formatBytes(chunk.byteSize)}</span>
        </span>
      </>
    );
  }

  return (
    <>
      <span className={chunk.fullStatus ? 'strip-badge ok' : 'strip-badge'}>
        {chunk.fullStatus ? 'Full' : 'Partial'}
      </span>
      <span className="strip-item">
        <span className="strip-label">Inhabited</span>
        <span className="strip-value">{formatTicks(chunk.inhabitedTicks)}</span>
      </span>
      <span className="strip-item">
        <span className="strip-label">Updated</span>
        <span className="strip-value">{formatUnixSeconds(chunk.lastUpdate)}</span>
      </span>
      <span className="strip-item">
        <span className="strip-label">Size</span>
        <span className="strip-value">{formatBytes(chunk.byteSize)}</span>
      </span>
      <span className="strip-item">
        <span className="strip-label">DV</span>
        <span className="strip-value">{chunk.dataVersion}</span>
      </span>
    </>
  );
}
