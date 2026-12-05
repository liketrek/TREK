// FE-M-PLACEHISTSECTION-001 to FE-M-PLACEHISTSECTION-004: the change history of a place
// on the phone (PLC-14), against a mocked hook.
import { historyEntries, historyEntry, historyState } from '../../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import { usePlaceHistory } from '../../../components/Collections/usePlaceHistory';
import MPlaceHistorySection from './MPlaceHistorySection';

vi.mock('../../../components/Collections/usePlaceHistory', () => ({ usePlaceHistory: vi.fn() }));

const hook = vi.mocked(usePlaceHistory);
const t = (k: string) => k;

function show(state = historyState()) {
  hook.mockReturnValue(state);
  render(<MPlaceHistorySection entry={libraryEntry()} language="en-GB" t={t} />);
  return state;
}

beforeEach(() => {
  hook.mockReset();
});

describe('MPlaceHistorySection', () => {
  it('FE-M-PLACEHISTSECTION-001: is not there before the first change', () => {
    show();
    expect(screen.queryByText('placeHistory.title')).toBeNull();
  });

  it('FE-M-PLACEHISTSECTION-002: a change shows from and to, where, who and when', () => {
    show(
      historyState({
        entries: [
          historyEntry(),
          historyEntry({
            id: 2,
            field: 'opening_hours',
            automatic: true,
            origin: { kind: 'list', collection_id: 9, collection_name: 'Favourites', collection_place_id: 900 },
          }),
        ],
      })
    );
    expect(screen.getByText('placeHistory.title')).toBeInTheDocument();
    expect(screen.getByText('Colosseo')).toHaveClass('line-through');
    expect(screen.getByText('Colosseum')).toBeInTheDocument();
    expect(screen.getByText('Rome 2026')).toBeInTheDocument();
    expect(screen.getByText(/anna/)).toBeInTheDocument();
    expect(screen.getByText('placeHistory.field.opening_hours')).toBeInTheDocument();
    expect(screen.getByText('Favourites')).toBeInTheDocument();
    expect(screen.getByText(/placeHistory\.automatic/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('FE-M-PLACEHISTSECTION-003: shows three at first, then all, then reads more', () => {
    const state = show(historyState({ entries: historyEntries(4), hasMore: true }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'placeHistory.showAll' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'placeHistory.more' }));
    expect(state.more).toHaveBeenCalledTimes(1);
  });

  it('FE-M-PLACEHISTSECTION-004: a few changes with more on the server still offer "show all"; loading waits', () => {
    show(historyState({ entries: historyEntries(2), hasMore: true, loadingMore: true }));
    expect(screen.getByRole('button', { name: 'placeHistory.showAll' })).toBeDisabled();
  });
});
