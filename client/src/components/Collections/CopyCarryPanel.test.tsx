// FE-COMP-COPYCARRY-001 to FE-COMP-COPYCARRY-004
import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import CopyCarryPanel from './CopyCarryPanel';

const t = (k: string) => k;

describe.each(['dialog', 'sheet'] as const)('CopyCarryPanel (%s)', (variant) => {
  it('FE-COMP-COPYCARRY-001: switches the notes and picks tags to take along', () => {
    const onIncludeNotes = vi.fn();
    const onToggleTag = vi.fn();
    render(
      <CopyCarryPanel
        options={{
          hasNotes: true,
          tags: [
            { id: 7, name: 'Coffee', color: '#f97316' },
            { id: 8, name: 'Late' },
          ],
        }}
        includeNotes={false}
        onIncludeNotes={onIncludeNotes}
        tagIds={[8]}
        onToggleTag={onToggleTag}
        variant={variant}
        t={t}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'collections.copyCarry.notes' }));
    expect(onIncludeNotes).toHaveBeenCalledWith(true);
    expect(screen.getByRole('button', { name: 'Late' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Coffee' }));
    expect(onToggleTag).toHaveBeenCalledWith(7);
  });

  it('FE-COMP-COPYCARRY-002: shows only what the places carry', () => {
    render(
      <CopyCarryPanel
        options={{ hasNotes: false, tags: [{ id: 7, name: 'Coffee' }] }}
        includeNotes={false}
        onIncludeNotes={vi.fn()}
        tagIds={[]}
        onToggleTag={vi.fn()}
        variant={variant}
        t={t}
      />
    );
    expect(screen.queryByText('collections.copyCarry.notes')).toBeNull();
    expect(screen.getByRole('button', { name: 'Coffee' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('FE-COMP-COPYCARRY-003: offers the own tags as their own group and toggles them apart from the labels', () => {
    const onToggleTag = vi.fn();
    const onTogglePersonalTag = vi.fn();
    render(
      <CopyCarryPanel
        options={{
          hasNotes: false,
          tags: [{ id: 7, name: 'Coffee' }],
          personalTags: [
            { id: 3, name: 'Wine', color: '#aa0000' },
            { id: 4, name: 'Beach', color: null },
          ],
        }}
        includeNotes={false}
        onIncludeNotes={vi.fn()}
        tagIds={[]}
        onToggleTag={onToggleTag}
        personalTagIds={[4]}
        onTogglePersonalTag={onTogglePersonalTag}
        variant={variant}
        t={t}
      />
    );
    const own = screen.getByRole('group', { name: 'collections.copyCarry.personalTags' });
    expect(screen.getByText('collections.copyCarry.personalTagsHint')).toBeInTheDocument();
    expect(within(own).getByRole('button', { name: 'Beach' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(own).getByRole('button', { name: 'Wine' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(own).queryByRole('button', { name: 'Coffee' })).toBeNull();
    fireEvent.click(within(own).getByRole('button', { name: 'Wine' }));
    expect(onTogglePersonalTag).toHaveBeenCalledWith(3);
    expect(onToggleTag).not.toHaveBeenCalled();
  });

  it('FE-COMP-COPYCARRY-004: no own tags group without tags or without a handler, and nothing picked by default', () => {
    const personalTags = [{ id: 3, name: 'Wine' }];
    const { rerender } = render(
      <CopyCarryPanel
        options={{ hasNotes: false, tags: [], personalTags }}
        includeNotes={false}
        onIncludeNotes={vi.fn()}
        tagIds={[]}
        onToggleTag={vi.fn()}
        variant={variant}
        t={t}
      />
    );
    expect(screen.queryByText('collections.copyCarry.personalTags')).toBeNull();
    rerender(
      <CopyCarryPanel
        options={{ hasNotes: false, tags: [], personalTags: [] }}
        includeNotes={false}
        onIncludeNotes={vi.fn()}
        tagIds={[]}
        onToggleTag={vi.fn()}
        onTogglePersonalTag={vi.fn()}
        variant={variant}
        t={t}
      />
    );
    expect(screen.queryByText('collections.copyCarry.personalTags')).toBeNull();
    rerender(
      <CopyCarryPanel
        options={{ hasNotes: false, tags: [], personalTags }}
        includeNotes={false}
        onIncludeNotes={vi.fn()}
        tagIds={[]}
        onToggleTag={vi.fn()}
        onTogglePersonalTag={vi.fn()}
        variant={variant}
        t={t}
      />
    );
    expect(screen.getByRole('button', { name: 'Wine' })).toHaveAttribute('aria-pressed', 'false');
  });
});
