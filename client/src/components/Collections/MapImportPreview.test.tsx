// FE-COMP-MAPIMPORT-001 to FE-COMP-MAPIMPORT-002
import type { CollectionFile } from '@trek/shared';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import MapImportPreview from './MapImportPreview';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);
const file = {
  format: 'trek.collection',
  version: 1,
  name: 'Lisbon',
  places: [
    { name: 'Belem', address: 'Belem, Lisbon', lat: 38.69, lng: -9.21 },
    { name: 'Alfama', lat: 38.71, lng: -9.13 },
  ],
} as unknown as CollectionFile;
const map = {
  folders: ['Sights', null],
  skipped: [
    { name: 'Tram 28', folder: null, reason: 'line' as const },
    { name: null, folder: null, reason: 'no_point' as const },
  ],
};

describe('MapImportPreview', () => {
  it('FE-COMP-MAPIMPORT-001: lists every place with its folder, and toggles one or all of them', () => {
    const onToggle = vi.fn();
    const onAll = vi.fn();
    render(<MapImportPreview file={file} map={map} picked={new Set([0, 1])} onToggle={onToggle} onAll={onAll} t={t} />);
    expect(screen.getByText('Sights')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Belem/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('checkbox', { name: /Alfama/ }));
    expect(onToggle).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'collections.file.mapNone' }));
    expect(onAll).toHaveBeenCalledWith(false);
  });

  it('FE-COMP-MAPIMPORT-002: says what was left out and why, on request', () => {
    render(<MapImportPreview file={file} map={map} picked={new Set([0])} onToggle={vi.fn()} onAll={vi.fn()} t={t} />);
    expect(screen.getByRole('button', { name: 'collections.file.mapAll' })).toBeInTheDocument();
    expect(screen.queryByText(/Tram 28/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /collections.file.mapSkipped/ }));
    expect(screen.getByText('Tram 28: collections.file.mapSkipLine')).toBeInTheDocument();
    expect(screen.getByText('collections.file.mapUnnamed: collections.file.mapSkipNoPoint')).toBeInTheDocument();
  });
});
