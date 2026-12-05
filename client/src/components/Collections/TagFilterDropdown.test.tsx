// FE-COMP-TAGFILTER-001 to FE-COMP-TAGFILTER-005
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import TagFilterDropdown from './TagFilterDropdown';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

/** The tag names of the places on show, as useTagOptions offers them: one per name, with a colour. */
const TAGS = [
  { name: 'Beach', color: '#aa0000' },
  { name: 'Coffee', color: null },
];

function mount(picked: string[], onToggle = vi.fn()) {
  render(<TagFilterDropdown tags={TAGS} picked={picked} onToggle={onToggle} t={t} />);
  return onToggle;
}

describe('TagFilterDropdown', () => {
  it('FE-COMP-TAGFILTER-001: is not drawn while no place on show has a tag', () => {
    const { container } = render(<TagFilterDropdown tags={[]} picked={[]} onToggle={vi.fn()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-TAGFILTER-002: the button names all tags, the one picked tag, or the count of picks', () => {
    const { rerender } = render(<TagFilterDropdown tags={TAGS} picked={[]} onToggle={vi.fn()} t={t} />);
    const all = screen.getByRole('button', { name: 'placeTags.title: placeTags.filterAll' });
    expect(all).toHaveClass('is-default');
    expect(all).toHaveAttribute('aria-expanded', 'false');

    rerender(<TagFilterDropdown tags={TAGS} picked={['Coffee']} onToggle={vi.fn()} t={t} />);
    expect(screen.getByRole('button', { name: 'placeTags.title: Coffee' })).not.toHaveClass('is-default');

    rerender(<TagFilterDropdown tags={TAGS} picked={['Beach', 'Coffee']} onToggle={vi.fn()} t={t} />);
    expect(
      screen.getByRole('button', { name: 'placeTags.title: placeTags.filterCount:{"count":2}' })
    ).toBeInTheDocument();

    // A picked name the places no longer carry still names the pick, as it was picked.
    rerender(<TagFilterDropdown tags={TAGS} picked={['Wine']} onToggle={vi.fn()} t={t} />);
    expect(screen.getByRole('button', { name: 'placeTags.title: Wine' })).toBeInTheDocument();
  });

  it('FE-COMP-TAGFILTER-003: opens a list with the picks marked whatever their case, and toggles a tag by its name', () => {
    const onToggle = mount(['beach']);
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.title: beach' }));
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
    expect(screen.getByRole('option', { name: 'Beach' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Coffee' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('option', { name: 'Coffee' }));
    expect(onToggle).toHaveBeenCalledWith('Coffee');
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
