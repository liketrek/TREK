// FE-COMP-ENTRYTAGSSEC-001 to FE-COMP-ENTRYTAGSSEC-009: the reader's own tags in the
// desktop sheet of All places (PLC-21), rendered against a mocked useEntryTags.
import type { PlacesLibraryDetailResponse, Tag } from '@trek/shared';

import { bothOrigins } from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import EntryTagsSection from './EntryTagsSection';
import type { useEntryTags } from './useEntryTags';

type EntryTags = ReturnType<typeof useEntryTags>;

const hook = vi.hoisted(() => ({ state: null as unknown as EntryTags, args: [] as unknown[] }));
vi.mock('./useEntryTags', () => ({
  useEntryTags: (args: unknown) => {
    hook.args.push(args);
    return hook.state;
  },
}));

vi.mock('../shared/ConfirmDialog', () => ({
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

function mount(over: Partial<EntryTags> = {}, data: PlacesLibraryDetailResponse | null = bothOrigins()) {
  hook.state = state(over);
  const onChanged = vi.fn();
  render(<EntryTagsSection data={data} onChanged={onChanged} t={t} />);
  return { tags: hook.state, onChanged };
}

const openPicker = () => fireEvent.click(screen.getByRole('button', { name: 'placeTags.add' }));

beforeEach(() => {
  hook.args.length = 0;
});

describe('EntryTagsSection', () => {
  it('FE-COMP-ENTRYTAGSSEC-001: without tags on the place it says they are private, and hands the entry to the hook', () => {
    const data = bothOrigins();
    const { onChanged } = mount({}, data);
    expect(screen.getByText('placeTags.private')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(hook.args[0]).toEqual({ entry: data.entry, onChanged, t });

    mount({}, null);
    expect(hook.args.at(-1)).toMatchObject({ entry: null });
  });

  it('FE-COMP-ENTRYTAGSSEC-002: shows the carried tags as chips that take a tag off', () => {
    const { tags } = mount({ assigned: [{ id: 1, name: 'Beach', color: null }], assignedIds: [1] });
    expect(screen.queryByText('placeTags.private')).toBeNull();
    expect(screen.getByText('Beach')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.removeFrom:{"name":"Beach"}' }));
    expect(tags.toggle).toHaveBeenCalledWith(1);
  });

  it('FE-COMP-ENTRYTAGSSEC-003: the picker ticks the carried tags and toggles one on a click', () => {
    const { tags } = mount({ assignedIds: [3] });
    openPicker();
    expect(screen.getByRole('button', { name: 'placeTags.add' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Wine' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Beach' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Beach' }));
    expect(tags.toggle).toHaveBeenCalledWith(1);
  });

  it('FE-COMP-ENTRYTAGSSEC-004: typing goes to the search, and a new name is made from it by click or Enter', () => {
    const { tags } = mount({ query: ' Rooftop ', matches: [], canCreate: true });
    openPicker();
    fireEvent.change(screen.getByRole('textbox', { name: 'placeTags.search' }), { target: { value: 'Roof' } });
    expect(tags.setQuery).toHaveBeenCalledWith('Roof');
    expect(screen.queryByText('placeTags.none')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.create:{"name":"Rooftop"}' }));
    expect(tags.createAndAdd).toHaveBeenCalledTimes(1);
    fireEvent.submit(screen.getByRole('textbox', { name: 'placeTags.search' }));
    expect(tags.createAndAdd).toHaveBeenCalledTimes(2);
  });

  it('FE-COMP-ENTRYTAGSSEC-005: Enter makes nothing when the name exists, and no match says so', () => {
    const { tags } = mount({ query: 'zz', matches: [], canCreate: false });
    openPicker();
    expect(screen.getByText('placeTags.none')).toBeInTheDocument();
    fireEvent.submit(screen.getByRole('textbox', { name: 'placeTags.search' }));
    expect(tags.createAndAdd).not.toHaveBeenCalled();
  });

  it('FE-COMP-ENTRYTAGSSEC-006: the create row is disabled while a change runs', () => {
    mount({ query: 'New', matches: [], canCreate: true, busy: true });
    openPicker();
    expect(screen.getByRole('button', { name: 'placeTags.create:{"name":"New"}' })).toBeDisabled();
  });

  it('FE-COMP-ENTRYTAGSSEC-007: renames a tag in place, or cancels without asking', () => {
    const { tags } = mount();
    openPicker();
    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.rename' })[0]);
    const input = screen.getByRole('textbox', { name: 'placeTags.rename' });
    expect(input).toHaveValue('Beach');
    fireEvent.change(input, { target: { value: 'Seaside' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    expect(tags.rename).toHaveBeenCalledWith(1, 'Seaside');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Beach' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.rename' })[1]);
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(tags.rename).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox', { name: 'placeTags.rename' })).toBeNull();
  });

  it('FE-COMP-ENTRYTAGSSEC-008: deleting asks first, and a click in the dialog keeps the picker open', () => {
    const { tags } = mount();
    openPicker();
    fireEvent.click(screen.getAllByRole('button', { name: 'placeTags.delete' })[1]);
    const dialog = screen.getByRole('dialog', { name: 'placeTags.deleteTitle:{"name":"Wine"}' });
    fireEvent.pointerDown(dialog);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'confirm' }));
    expect(tags.destroy).toHaveBeenCalledWith(3);
  });

  it('FE-COMP-ENTRYTAGSSEC-009: a press outside closes the picker, one inside keeps it, and the button toggles it', () => {
    mount();
    openPicker();
    fireEvent.pointerDown(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    openPicker();
    openPicker();
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
