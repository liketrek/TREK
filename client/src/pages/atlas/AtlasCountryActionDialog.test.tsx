// FE-ATLAS2-VIEWA-100 to FE-ATLAS2-VIEWA-111: the desktop country / region action dialog over a faked
// useAtlasCountryActions (the hook has its own tests).
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import CountryActionDialog, { type CountryActionDialogProps } from './AtlasCountryActionDialog';
import type { AtlasConfirmAction } from './useAtlasCountryActions';

const actions = vi.hoisted(() => ({
  onWishlist: false,
  markCountry: vi.fn(),
  markRegion: vi.fn(),
  unmarkRegion: vi.fn(),
  addBucket: vi.fn(),
  removeBucket: vi.fn(),
  received: [] as unknown[],
}));

vi.mock('./useAtlasCountryActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useAtlasCountryActions')>()),
  useAtlasCountryActions: (opts: unknown) => {
    actions.received.push(opts);
    return actions;
  },
}));

// The real select opens a portal menu; a native one shows the same options and change.
vi.mock('../../components/shared/CustomSelect', () => ({
  default: ({
    id,
    value,
    onChange,
    options,
  }: {
    id: string;
    value: string;
    onChange: (v: string) => void;
    options: Array<{ value: string; label: string }>;
  }) => (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

const t = (k: string) => k;

function props(confirmAction: AtlasConfirmAction | null, over: Partial<CountryActionDialogProps> = {}) {
  return {
    t,
    language: 'en',
    confirmAction,
    setConfirmAction: vi.fn(),
    executeConfirmAction: vi.fn(),
    bucketMonth: 0,
    setBucketMonth: vi.fn(),
    bucketYear: 0,
    setBucketYear: vi.fn(),
    setData: vi.fn(),
    visitedRegions: {},
    setVisitedRegions: vi.fn(),
    bucketList: [],
    setBucketList: vi.fn(),
    handleDeleteBucketItem: vi.fn(async () => undefined),
    ...over,
  } satisfies CountryActionDialogProps;
}

const FRANCE: AtlasConfirmAction = { type: 'choose', code: 'FR', name: 'France' };
const BAVARIA: AtlasConfirmAction = {
  type: 'choose-region',
  code: 'DE',
  name: 'Bavaria',
  regionCode: 'DE-BY',
  countryName: 'Germany',
};

beforeEach(() => {
  actions.onWishlist = false;
  actions.received = [];
  for (const fn of [
    actions.markCountry,
    actions.markRegion,
    actions.unmarkRegion,
    actions.addBucket,
    actions.removeBucket,
  ])
    fn.mockClear();
});

describe('CountryActionDialog', () => {
  it('FE-ATLAS2-VIEWA-100: without a confirm action nothing shows, the hook still runs', () => {
    const { container } = render(<CountryActionDialog {...props(null)} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(actions.received).toHaveLength(1);
  });

  it('FE-ATLAS2-VIEWA-101: a country offers to mark it or wish for it, with its flag and name', () => {
    const p = props(FRANCE);
    render(<CountryActionDialog {...p} />);
    expect(screen.getByRole('heading', { name: 'France' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'FR' })).toHaveAttribute('src', 'https://flagcdn.com/w80/fr.png');
    expect(screen.getByText('atlas.markVisitedHint')).toBeInTheDocument();
    expect(screen.getByText('atlas.addToBucketHint')).toBeInTheDocument();
    expect(screen.queryByText('atlas.removeFromBucket')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas\.markVisited/ }));
    expect(actions.markCountry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /atlas\.addToBucket/ }));
    expect(p.setConfirmAction).toHaveBeenCalledWith({ ...FRANCE, type: 'bucket' });
  });

  it('FE-ATLAS2-VIEWA-102: cancel and the close button both close the dialog', () => {
    const p = props(FRANCE);
    render(<CountryActionDialog {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(p.setConfirmAction).toHaveBeenCalledTimes(2);
    expect(p.setConfirmAction).toHaveBeenNthCalledWith(1, null);
    expect(p.setConfirmAction).toHaveBeenNthCalledWith(2, null);
  });

  it('FE-ATLAS2-VIEWA-103: a country already on the wishlist offers to remove it', () => {
    actions.onWishlist = true;
    render(<CountryActionDialog {...props(FRANCE)} />);
    expect(screen.getByText('atlas.removeFromBucketHint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas\.removeFromBucket/ }));
    expect(actions.removeBucket).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-104: a code that is not ISO A2 gets no flag image', () => {
    render(<CountryActionDialog {...props({ type: 'choose', code: 'XKX', name: 'Kosovo' })} />);
    expect(screen.getByRole('heading', { name: 'Kosovo' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-105: a region names its country and offers to mark it or wish for it', () => {
    const p = props(BAVARIA);
    render(<CountryActionDialog {...p} />);
    expect(screen.getByRole('heading', { name: 'Bavaria' })).toBeInTheDocument();
    expect(screen.getByText('Germany')).toBeInTheDocument();
    expect(screen.getByText('atlas.markRegionVisitedHint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas\.markVisited/ }));
    expect(actions.markRegion).toHaveBeenCalledWith();
    fireEvent.click(screen.getByRole('button', { name: /atlas\.addToBucket/ }));
    expect(p.setConfirmAction).toHaveBeenCalledWith({ ...BAVARIA, type: 'bucket' });
  });

  it('FE-ATLAS2-VIEWA-106: marking asks to confirm and the primary button confirms', () => {
    const p = props({ ...FRANCE, type: 'mark' });
    render(<CountryActionDialog {...p} />);
    expect(screen.getByText('atlas.confirmMark')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.markVisited' }));
    expect(p.executeConfirmAction).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-107: unmarking a country asks and the danger button confirms', () => {
    const p = props({ ...FRANCE, type: 'unmark' });
    render(<CountryActionDialog {...p} />);
    expect(screen.getByText('atlas.confirmUnmark')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.unmark' }));
    expect(p.executeConfirmAction).toHaveBeenCalledTimes(1);
    expect(actions.unmarkRegion).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWA-108: unmarking a region asks and the danger button unmarks the region', () => {
    const p = props({ ...BAVARIA, type: 'unmark-region' });
    render(<CountryActionDialog {...p} />);
    expect(screen.getByText('atlas.confirmUnmarkRegion')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.unmark' }));
    expect(actions.unmarkRegion).toHaveBeenCalledTimes(1);
    expect(p.executeConfirmAction).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWA-109: the wish step asks when, with months and twenty years, and goes back to the choice', () => {
    const p = props({ ...FRANCE, type: 'bucket' }, { bucketMonth: 0, bucketYear: 0 });
    render(<CountryActionDialog {...p} />);
    expect(screen.getByText('atlas.bucketWhen')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'common.cancel' })).not.toBeInTheDocument();
    const month = screen.getByLabelText('atlas.month');
    const year = screen.getByLabelText('atlas.year');
    expect(within(month).getAllByRole('option')).toHaveLength(13);
    expect(within(month).getAllByRole('option')[0]).toHaveTextContent('common.none');
    expect(within(month).getAllByRole('option')[1]).toHaveTextContent('January');
    const years = within(year).getAllByRole('option');
    expect(years).toHaveLength(21);
    const now = new Date().getFullYear();
    expect(years[1]).toHaveTextContent(String(now));
    expect(years[20]).toHaveTextContent(String(now + 19));
    fireEvent.change(month, { target: { value: '4' } });
    expect(p.setBucketMonth).toHaveBeenCalledWith(4);
    fireEvent.change(year, { target: { value: String(now + 1) } });
    expect(p.setBucketYear).toHaveBeenCalledWith(now + 1);
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
    expect(p.setConfirmAction).toHaveBeenCalledWith({ ...FRANCE, type: 'choose' });
  });

  it('FE-ATLAS2-VIEWA-110: back from a region wish returns to the region choice', () => {
    const p = props({ ...BAVARIA, type: 'bucket' });
    render(<CountryActionDialog {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
    expect(p.setConfirmAction).toHaveBeenCalledWith({ ...BAVARIA, type: 'choose-region' });
  });

  it('FE-ATLAS2-VIEWA-111: adding the wish passes the month target and clears the picker once added', () => {
    const p = props({ ...FRANCE, type: 'bucket' }, { bucketMonth: 4, bucketYear: 2027 });
    render(<CountryActionDialog {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.addToBucket' }));
    expect(actions.addBucket).toHaveBeenCalledTimes(1);
    const [target, onAdded] = actions.addBucket.mock.calls[0] as [string | null, () => void];
    expect(target).toBe('2027-04');
    expect(p.setBucketMonth).not.toHaveBeenCalled();
    onAdded();
    expect(p.setBucketMonth).toHaveBeenCalledWith(0);
    expect(p.setBucketYear).toHaveBeenCalledWith(0);
  });
});
