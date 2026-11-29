// FE-COMP-COLLOCSEARCH-001 to FE-COMP-COLLOCSEARCH-002
import { fireEvent, render, screen, waitFor } from '../../../../tests/helpers/render';
import { CollectionLocationSearch } from '../../../components/Collections/CollectionLocationSearch';
import { searchMapSpots } from '../../../repo/mapMatchRepo';
import MCollLocationSearch from './MCollLocationSearch';

vi.mock('../../../repo/mapMatchRepo', () => ({ searchMapSpots: vi.fn() }));

const t = (k: string) => k;
const SPOT = { lat: 35.66, lng: 139.7, label: 'Kissa Sakaiki, Shibuya', address: 'Shibuya' };

describe.each([
  ['desktop', CollectionLocationSearch],
  ['phone', MCollLocationSearch],
])('the %s position search', (_name, Row) => {
  beforeEach(() => vi.mocked(searchMapSpots).mockReset());

  it('FE-COMP-COLLOCSEARCH-001: says why the place is not on the map, and once a hit is picked that the save will put it there', () => {
    const { rerender } = render(<Row picked={false} onPick={vi.fn()} t={t} />);
    expect(screen.getByText('collections.findPositionHint')).toBeInTheDocument();
    rerender(<Row picked onPick={vi.fn()} t={t} />);
    expect(screen.queryByText('collections.findPositionHint')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('collections.findPositionPicked');
  });

  it('FE-COMP-COLLOCSEARCH-002: searches on submit and hands a picked hit over', async () => {
    vi.mocked(searchMapSpots).mockResolvedValue([SPOT]);
    const onPick = vi.fn();
    render(<Row picked={false} onPick={onPick} t={t} />);
    fireEvent.change(screen.getByPlaceholderText('collections.findPositionPlaceholder'), {
      target: { value: 'kissa' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'common.search' }));
    fireEvent.click(await screen.findByRole('button', { name: SPOT.label }));
    expect(onPick).toHaveBeenCalledWith(SPOT);
    await waitFor(() => expect(screen.queryByRole('button', { name: SPOT.label })).toBeNull());
  });
});
