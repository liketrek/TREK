// FE-ATLAS2-VIEWB-030 to FE-ATLAS2-VIEWB-035: what the globe shows while it is not ready.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeStatus from './AtlasGlobeStatus';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AtlasGlobeStatus', () => {
  it('FE-ATLAS2-VIEWB-030: a load failure says so, quotes the reason and retries the load', () => {
    const retryLoad = vi.fn();
    render(<AtlasGlobeStatus s={viewState({ error: 'HTTP 500 on manifest', retryLoad })} />);
    expect(screen.getByText('atlas.globe.loadFailed')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.loadFailedHint')).toBeInTheDocument();
    expect(screen.getByText('HTTP 500 on manifest')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas.globe.retry/ }));
    expect(retryLoad).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWB-031: a WebGL failure says the browser cannot draw and reloads the page', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const retryLoad = vi.fn();
    render(<AtlasGlobeStatus s={viewState({ error: 'WebGL2 not supported', retryLoad })} />);
    expect(screen.getByText('atlas.globe.noWebgl')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.noWebglHint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas.globe.retry/ }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(retryLoad).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWB-032: a lost context and a shader error count as WebGL failures too', () => {
    for (const error of ['Context lost', 'shader compile failed']) {
      const { unmount } = render(<AtlasGlobeStatus s={viewState({ error })} />);
      expect(screen.getByText('atlas.globe.noWebgl')).toBeInTheDocument();
      unmount();
    }
  });

  it('FE-ATLAS2-VIEWB-033: while data or map are missing it shows the spinner', () => {
    const { rerender } = render(<AtlasGlobeStatus s={viewState({ data: null, manifest: {} })} />);
    expect(screen.getByText('atlas.globe.loading')).toBeInTheDocument();
    rerender(<AtlasGlobeStatus s={viewState({ data: {}, manifest: null })} />);
    expect(screen.getByText('atlas.globe.loading')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-034: once data and map are there it shows nothing', () => {
    const { container } = render(<AtlasGlobeStatus s={viewState({ data: {}, manifest: {} })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-ATLAS2-VIEWB-035: an error wins over a globe that has its data', () => {
    render(<AtlasGlobeStatus s={viewState({ data: {}, manifest: {}, error: 'boom' })} />);
    expect(screen.getByText('atlas.globe.loadFailed')).toBeInTheDocument();
    expect(screen.queryByText('atlas.globe.loading')).not.toBeInTheDocument();
  });
});
