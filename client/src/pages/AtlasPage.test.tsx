// FE-PAGE-ATLAS-001
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '../../tests/helpers/render';
import AtlasPage from './AtlasPage';

vi.mock('./atlas/AtlasGlobeView', () => ({
  default: () => <div data-testid="atlas-globe-view" />,
}));

vi.mock('../components/Help/HelpAnchor', () => ({
  default: ({ id }: { id: string }) => <div data-testid={`help-anchor-${id}`} />,
}));

describe('AtlasPage', () => {
  it('FE-PAGE-ATLAS-001: renders the globe view under the atlas help anchor', () => {
    render(<AtlasPage />);
    expect(screen.getByTestId('help-anchor-atlas')).toBeInTheDocument();
    expect(screen.getByTestId('atlas-globe-view')).toBeInTheDocument();
  });
});
