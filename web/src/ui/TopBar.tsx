import type { DimensionListing, LevelInfo } from '../world/types';
import { formatDimensionLabel } from './format';

export interface TopBarProps {
  readonly opening: boolean;
  readonly levelInfo: LevelInfo | null;
  readonly dimensions: readonly DimensionListing[];
  readonly activeDimensionId: string | null;
  readonly error: string | null;
  readonly onOpenWorld: () => void;
  readonly onSelectDimension: (dimensionId: string) => void;
  readonly onDismissError: () => void;
}

export function TopBar({
  opening,
  levelInfo,
  dimensions,
  activeDimensionId,
  error,
  onOpenWorld,
  onSelectDimension,
  onDismissError,
}: TopBarProps) {
  return (
    <header className="top-bar">
      <div className="top-bar-group">
        <button
          type="button"
          className="btn btn-primary"
          disabled={opening}
          onClick={onOpenWorld}
        >
          {opening ? 'Opening…' : 'Open World'}
        </button>

        {levelInfo && (
          <div className="world-meta" data-testid="world-meta">
            <span className="world-name">{levelInfo.levelName}</span>
            <span className="world-version">{levelInfo.versionName}</span>
          </div>
        )}
      </div>

      {dimensions.length > 0 && (
        <nav className="dimension-tabs" aria-label="Dimensions">
          {dimensions.map((dim) => {
            const active = dim.id === activeDimensionId;
            return (
              <button
                key={dim.id}
                type="button"
                className={active ? 'btn btn-tab active' : 'btn btn-tab'}
                aria-pressed={active}
                onClick={() => onSelectDimension(dim.id)}
              >
                {formatDimensionLabel(dim.id)}
                <span className="tab-count">{dim.regions.size}</span>
              </button>
            );
          })}
        </nav>
      )}

      {error && (
        <div className="error-banner" role="alert">
          <span className="error-text">{error}</span>
          <button
            type="button"
            className="btn-dismiss"
            aria-label="Dismiss error"
            onClick={onDismissError}
          >
            ×
          </button>
        </div>
      )}
    </header>
  );
}
