// FE-COMP-COPYCARRY-001 to FE-COMP-COPYCARRY-002
import { fireEvent, render, screen } from '../../../tests/helpers/render';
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
});
