// FE-MOB-ENTRYTAGS-001 to FE-MOB-ENTRYTAGS-006: the reader's own tags on a place in the
// phone sheet of All places (PLC-21), rendered against a mocked useEntryTags.
import type { Tag } from '@trek/shared';

import { bothOrigins } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import type { useEntryTags } from '../../../components/Collections/useEntryTags';
import MEntryTagsSection from './MEntryTagsSection';

type EntryTags = ReturnType<typeof useEntryTags>;

const hook = vi.hoisted(() => ({ state: null as unknown as EntryTags, args: [] as unknown[] }));
vi.mock('../../../components/Collections/useEntryTags', () => ({
  useEntryTags: (args: unknown) => {
    hook.args.push(args);
    return hook.state;
  },
}));

vi.mock('../../../components/shared/ConfirmDialog', () => ({
  default: ({ isOpen, onConfirm, title }: { isOpen: boolean; onConfirm: () => void; title: string }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <button type="button" onClick={onConfirm}>
          confirm
        </button>
      </div>
    ) : null,
}));

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const tag = (id: number, name: string, color = '#aa0000'): Tag => ({ id, user_id: 1, trip_id: null, name, color });
const BEACH = tag(1, 'Beach');
const WINE = tag(3, 'Wine', '');

function state(over: Partial<EntryTags> = {}): EntryTags {
  return {
    all: [BEACH, WINE],
    assigned: [],
    assignedIds: [],
    query: '',
    setQuery: vi.fn(),
    matches: [BEACH, WINE],
    canCreate: false,
    toggle: vi.fn(() => Promise.resolve()),
    createAndAdd: vi.fn(() => Promise.resolve()),
    rename: vi.fn(() => Promise.resolve()),
    destroy: vi.fn(() => Promise.resolve()),
    busy: false,
    ...over,
  };
}

function mount(over: Partial<EntryTags> = {}) {
  hook.state = state(over);
  render(<MEntryTagsSection data={bothOrigins()} onChanged={vi.fn()} t={t} />);
  return hook.state;
}

const openPicker = () => fireEvent.click(screen.getByRole('button', { name: 'placeTags.add' }));

beforeEach(() => {
  hook.args.length = 0;
});

describe('MEntryTagsSection', () => {
  it('FE-MOB-ENTRYTAGS-001: says the tags are private until the picker opens, and the button closes it again', () => {
    mount();
    expect(screen.getByText('placeTags.private')).toBeInTheDocument();
    openPicker();
    expect(screen.queryByText('placeTags.private')).toBeNull();
    const close = screen.getByRole('button', { name: 'common.close' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(close);
    expect(screen.queryByRole('textbox', { name: 'placeTags.search' })).toBeNull();
  });

  it('FE-MOB-ENTRYTAGS-002: shows the carried tags as chips and ticks them in the picker', () => {
    const tags = mount({ assigned: [{ id: 3, name: 'Wine', color: null }], assignedIds: [3] });
    expect(screen.getByText('Wine')).toBeInTheDocument();
    openPicker();
    expect(screen.getByRole('button', { name: 'Wine' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Beach' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Beach' }));
    expect(tags.toggle).toHaveBeenCalledWith(1);
  });

  it('FE-MOB-ENTRYTAGS-003: types into the search and makes a new tag from it by tap or Enter', () => {
    const tags = mount({ query: ' Rooftop ', matches: [], canCreate: true });
    openPicker();
    const search = screen.getByRole('textbox', { name: 'placeTags.search' });
    fireEvent.change(search, { target: { value: 'R' } });
    expect(tags.setQuery).toHaveBeenCalledWith('R');
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.create:{"name":"Rooftop"}' }));
    fireEvent.submit(search);
    expect(tags.createAndAdd).toHaveBeenCalledTimes(2);
  });

  it('FE-MOB-ENTRYTAGS-004: no match and nothing to make says so, and Enter makes nothing', () => {
    const tags = mount({ query: 'zz', matches: [] });
    openPicker();
    expect(screen.getByText('placeTags.none')).toBeInTheDocument();
    fireEvent.submit(screen.getByRole('textbox', { name: 'placeTags.search' }));
    expect(tags.createAndAdd).not.toHaveBeenCalled();
  });

  it('FE-MOB-ENTRYTAGS-005: renames a tag in place, or cancels', () => {
    const tags = mount();
    openPicker();
    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.rename' })[1]);
    const input = screen.getByRole('textbox', { name: 'placeTags.rename' });
    expect(input).toHaveValue('Wine');
    fireEvent.change(input, { target: { value: 'Red wine' } });
    fireEvent.submit(input);
    expect(tags.rename).toHaveBeenCalledWith(3, 'Red wine');

    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.rename' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(screen.queryByRole('textbox', { name: 'placeTags.rename' })).toBeNull();
    expect(tags.rename).toHaveBeenCalledTimes(1);
  });

  it('FE-MOB-ENTRYTAGS-006: deleting asks first and then deletes the tag', () => {
    const tags = mount();
    openPicker();
    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.delete' })[0]);
    expect(screen.getByRole('dialog', { name: 'placeTags.deleteTitle:{"name":"Beach"}' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'confirm' }));
    expect(tags.destroy).toHaveBeenCalledWith(1);
  });
});
