// FE-COMP-PLACESHEETTABS-001 to FE-COMP-PLACESHEETTABS-005: the tabs of the one place view
// on the desktop.
import { libraryEntry, placeSheetState } from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import PlaceSheetTabs from './PlaceSheetTabs';

/** Which part each view was handed; the views have their own tests. */
const views = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>>);
const view = vi.hoisted(
  () => (name: string) =>
    function View(props: Record<string, unknown>) {
      views[name] = props;
      return <div data-testid={`view-${name}`} />;
    }
);

vi.mock('./VisitsSection', () => ({ VisitsView: view('visits') }));
vi.mock('./OriginNotesSection', () => ({ OriginNotesView: view('notes') }));
vi.mock('./PlaceActivitiesSection', () => ({ PlaceActivitiesView: view('activities') }));
vi.mock('./PlaceMediaSection', () => ({ PlaceMediaView: view('media') }));
vi.mock('./PlaceHistorySection', () => ({ PlaceHistoryView: view('history') }));

const t = (k: string) => k;

beforeEach(() => {
  for (const key of Object.keys(views)) delete views[key];
});

describe('PlaceSheetTabs', () => {
  it('FE-COMP-PLACESHEETTABS-001: five tabs in order, the open one selected, each counting what it holds', () => {
    const sheet = placeSheetState({ counts: { overview: 0, notes: 2, activities: 0, media: 5, history: 1 } });
    render(<PlaceSheetTabs sheet={sheet} overview={null} language="en" onClose={vi.fn()} t={t} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'placeSheet.tab.overview',
      'placeSheet.tab.notes2',
      'placeSheet.tab.activities',
      'placeSheet.tab.media5',
      'placeSheet.tab.history1',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0].id);
    fireEvent.click(tabs[3]);
    expect(sheet.setTab).toHaveBeenCalledWith('media');
  });

  it("FE-COMP-PLACESHEETTABS-002: the overview holds the caller's part and the visits", () => {
    const sheet = placeSheetState();
    render(<PlaceSheetTabs sheet={sheet} overview={<p>where it is kept</p>} language="en" onClose={vi.fn()} t={t} />);
    expect(screen.getByText('where it is kept')).toBeInTheDocument();
    expect(views.visits).toMatchObject({ state: sheet.visits, language: 'en' });
    expect(views.notes).toBeUndefined();
  });

  it('FE-COMP-PLACESHEETTABS-003: each other tab shows its own part, the history in full', () => {
    for (const tab of ['notes', 'activities', 'media', 'history'] as const) {
      const sheet = placeSheetState({ tab, entry: libraryEntry({ name: 'Arena' }) });
      const { unmount } = render(
        <PlaceSheetTabs sheet={sheet} overview={<p>overview</p>} language="de" onClose={vi.fn()} t={t} />
      );
      expect(screen.getByTestId(`view-${tab}`)).toBeInTheDocument();
      expect(views[tab]).toMatchObject({ state: sheet[tab] });
      expect(screen.queryByText('overview')).toBeNull();
      unmount();
    }
    expect(views.activities).toMatchObject({ language: 'de' });
    expect(views.media).toMatchObject({ label: 'Arena' });
    expect(views.history).toMatchObject({ language: 'de', folded: false });
  });

  it('FE-COMP-PLACESHEETTABS-004: an empty tab says so quietly instead of its part', () => {
    const sheet = placeSheetState({
      tab: 'activities',
      empty: { overview: false, notes: false, activities: true, media: false, history: false },
    });
    render(<PlaceSheetTabs sheet={sheet} overview={null} language="en" onClose={vi.fn()} t={t} />);
    expect(screen.getByText('placeSheet.empty.activities')).toBeInTheDocument();
    expect(screen.queryByTestId('view-activities')).toBeNull();
  });

  it('FE-COMP-PLACESHEETTABS-005: the close button at the end of the tabs closes the dialog', () => {
    const onClose = vi.fn();
    render(<PlaceSheetTabs sheet={placeSheetState()} overview={null} language="en" onClose={onClose} t={t} />);
    expect(screen.getByRole('tablist', { name: 'placeSheet.tabs' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
