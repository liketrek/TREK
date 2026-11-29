// FE-MOB-PLACESHEETTABS-001 to FE-MOB-PLACESHEETTABS-004: the tabs of the one place view on
// the phone, the desktop's twin.
import { libraryEntry, placeSheetState } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import MPlaceSheetTabs from './MPlaceSheetTabs';

/** Which part each view was handed; the views have their own tests. */
const views = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>>);
const view = vi.hoisted(
  () => (name: string) =>
    function View(props: Record<string, unknown>) {
      views[name] = props;
      return <div data-testid={`view-${name}`} />;
    }
);

vi.mock('./MVisitsSection', () => ({ MVisitsView: view('visits') }));
vi.mock('./MOriginNotesSection', () => ({ MOriginNotesView: view('notes') }));
vi.mock('./MPlaceActivitiesSection', () => ({ MPlaceActivitiesView: view('activities') }));
vi.mock('./MPlaceMediaSection', () => ({ MPlaceMediaView: view('media') }));
vi.mock('./MPlaceHistorySection', () => ({ MPlaceHistoryView: view('history') }));

const t = (k: string) => k;

beforeEach(() => {
  for (const key of Object.keys(views)) delete views[key];
});

describe('MPlaceSheetTabs', () => {
  it('FE-MOB-PLACESHEETTABS-001: five pills in order, the open one selected, each counting what it holds', () => {
    const sheet = placeSheetState({
      tab: 'notes',
      counts: { overview: 0, notes: 3, activities: 1, media: 0, history: 0 },
    });
    render(<MPlaceSheetTabs sheet={sheet} overview={null} language="en" t={t} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'placeSheet.tab.overview',
      'placeSheet.tab.notes3',
      'placeSheet.tab.activities1',
      'placeSheet.tab.media',
      'placeSheet.tab.history',
    ]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[1].id);
    fireEvent.click(tabs[4]);
    expect(sheet.setTab).toHaveBeenCalledWith('history');
  });

  it("FE-MOB-PLACESHEETTABS-002: the overview holds the caller's part and the visits", () => {
    const sheet = placeSheetState();
    render(<MPlaceSheetTabs sheet={sheet} overview={<p>the tags and origins</p>} language="en" t={t} />);
    expect(screen.getByText('the tags and origins')).toBeInTheDocument();
    expect(views.visits).toMatchObject({ state: sheet.visits, language: 'en' });
  });

  it('FE-MOB-PLACESHEETTABS-003: each other tab shows its own part, the history in full', () => {
    for (const tab of ['notes', 'activities', 'media', 'history'] as const) {
      const sheet = placeSheetState({ tab, entry: libraryEntry({ name: 'Arena' }) });
      const { unmount } = render(<MPlaceSheetTabs sheet={sheet} overview={<p>overview</p>} language="fr" t={t} />);
      expect(views[tab]).toMatchObject({ state: sheet[tab] });
      expect(screen.queryByText('overview')).toBeNull();
      unmount();
    }
    expect(views.media).toMatchObject({ label: 'Arena' });
    expect(views.history).toMatchObject({ language: 'fr', folded: false });
  });

  it('FE-MOB-PLACESHEETTABS-004: an empty tab says so instead of its part, and media needs a place', () => {
    const empty = placeSheetState({
      tab: 'history',
      empty: { overview: false, notes: false, activities: false, media: false, history: true },
    });
    const { unmount } = render(<MPlaceSheetTabs sheet={empty} overview={null} language="en" t={t} />);
    expect(screen.getByText('placeSheet.empty.history')).toBeInTheDocument();
    expect(screen.queryByTestId('view-history')).toBeNull();
    unmount();

    render(
      <MPlaceSheetTabs sheet={placeSheetState({ tab: 'media', entry: null })} overview={null} language="en" t={t} />
    );
    expect(screen.queryByTestId('view-media')).toBeNull();
  });
});
