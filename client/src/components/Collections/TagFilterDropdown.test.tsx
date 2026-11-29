// FE-COMP-TAGFILTER-001 to FE-COMP-TAGFILTER-005
import type { Tag } from '@trek/shared';

import { fireEvent, render, screen } from '../../../tests/helpers/render';
import TagFilterDropdown from './TagFilterDropdown';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const tag = (id: number, name: string, color = '#aa0000'): Tag => ({ id, user_id: 1, trip_id: null, name, color });
const TAGS = [tag(1, 'Beach'), tag(2, 'Coffee', '')];

function mount(picked: number[], onToggle = vi.fn()) {
  render(<TagFilterDropdown tags={TAGS} picked={picked} onToggle={onToggle} t={t} />);
  return onToggle;
}

describe('TagFilterDropdown', () => {
  it('FE-COMP-TAGFILTER-001: is not drawn while the reader has no tags', () => {
    const { container } = render(<TagFilterDropdown tags={[]} picked={[]} onToggle={vi.fn()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-TAGFILTER-002: the button names all tags, the one picked tag, or the count of picks', () => {
    const { rerender } = render(<TagFilterDropdown tags={TAGS} picked={[]} onToggle={vi.fn()} t={t} />);
    const all = screen.getByRole('button', { name: 'placeTags.title: placeTags.filterAll' });
    expect(all).toHaveClass('is-default');
    expect(all).toHaveAttribute('aria-expanded', 'false');

    rerender(<TagFilterDropdown tags={TAGS} picked={[2]} onToggle={vi.fn()} t={t} />);
    expect(screen.getByRole('button', { name: 'placeTags.title: Coffee' })).not.toHaveClass('is-default');

    rerender(<TagFilterDropdown tags={TAGS} picked={[1, 2]} onToggle={vi.fn()} t={t} />);
    expect(
      screen.getByRole('button', { name: 'placeTags.title: placeTags.filterCount:{"count":2}' })
    ).toBeInTheDocument();

    // A pick whose tag is gone names nothing rather than failing.
    rerender(<TagFilterDropdown tags={TAGS} picked={[99]} onToggle={vi.fn()} t={t} />);
    expect(screen.getByRole('button', { name: 'placeTags.title:' })).toBeInTheDocument();
  });

  it('FE-COMP-TAGFILTER-003: opens a list with the picks marked and toggles a tag on a click', () => {
    const onToggle = mount([1]);
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.title: Beach' }));
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
    expect(screen.getByRole('option', { name: 'Beach' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Coffee' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('option', { name: 'Coffee' }));
    expect(onToggle).toHaveBeenCalledWith(2);
    // Several picks at once: the list stays open after a pick.
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('FE-COMP-TAGFILTER-004: Escape and a press outside close the list, a press inside keeps it', () => {
    mount([]);
    const button = screen.getByRole('button', { name: 'placeTags.title: placeTags.filterAll' });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(button);
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('FE-COMP-TAGFILTER-005: the button closes the list it opened', () => {
    mount([]);
    const button = screen.getByRole('button', { name: 'placeTags.title: placeTags.filterAll' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(button);
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
