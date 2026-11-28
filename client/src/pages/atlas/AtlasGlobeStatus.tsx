import { Globe2, Loader2, RotateCw } from 'lucide-react';
import React from 'react';
import { fs } from '../../components/shared/DialogShell';
import type { AtlasGlobeState } from './useAtlasGlobe';

/**
 * What the globe shows while it is not ready: a quiet spinner while the data
 * and the map load, and a card that says what went wrong when the globe cannot
 * draw (no WebGL 2, a lost context, data that did not load), with a retry.
 */
export default function AtlasGlobeStatus({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  if (s.error) {
    const webgl = /webgl|context|shader/i.test(s.error);
    return (
      <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center p-6">
        <div className="ag-liquid pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-[22px] px-6 py-6 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-tertiary text-content-secondary">
            <Globe2 size={22} />
          </span>
          <div className="font-semibold text-content" style={fs(15, 'body')}>
            {s.t(webgl ? 'atlas.globe.noWebgl' : 'atlas.globe.loadFailed')}
          </div>
          <div className="text-content-muted" style={fs(12.5, 'caption')}>
            {s.t(webgl ? 'atlas.globe.noWebglHint' : 'atlas.globe.loadFailedHint')}
          </div>
          {/* The technical reason, small: what to quote in a bug report. */}
          <code
            className="max-w-full break-words rounded-lg bg-surface-tertiary px-2.5 py-1.5 text-content-faint"
            style={fs(11, 'caption')}
          >
            {s.error}
          </code>
          <button
            type="button"
            onClick={webgl ? () => window.location.reload() : s.retryLoad}
            className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 font-medium text-accent-text"
            style={fs(13, 'body')}
          >
            <RotateCw size={14} /> {s.t('atlas.globe.retry')}
          </button>
        </div>
      </div>
    );
  }
  if (s.data && s.manifest) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
      <span
        className="ag-liquid inline-flex items-center gap-2 rounded-full px-4 py-2 text-content-secondary"
        style={fs(12.5, 'caption')}
      >
        <Loader2 size={14} className="animate-spin" /> {s.t('atlas.globe.loading')}
      </span>
    </div>
  );
}
