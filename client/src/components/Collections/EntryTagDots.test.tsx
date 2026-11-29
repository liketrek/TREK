// FE-COMP-ENTRYTAGDOTS-001 to FE-COMP-ENTRYTAGDOTS-002
import { render, screen } from '../../../tests/helpers/render';
import EntryTagDots from './EntryTagDots';

describe('EntryTagDots', () => {
  it('FE-COMP-ENTRYTAGDOTS-001: draws nothing for a row without tags', () => {
    const { container, rerender } = render(<EntryTagDots tags={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<EntryTagDots tags={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-ENTRYTAGDOTS-002: one dot per tag up to four, named by all of them, in their colour or the accent', () => {
    const tags = [
      { id: 1, name: 'Beach', color: '#ff0000' },
      { id: 2, name: 'Coffee', color: null },
      { id: 3, name: 'Late', color: '#00ff00' },
      { id: 4, name: 'Wine', color: '#0000ff' },
      { id: 5, name: 'Zoo', color: '#ffff00' },
    ];
    render(<EntryTagDots tags={tags} />);
    const dots = screen.getByRole('img', { name: 'Beach, Coffee, Late, Wine, Zoo' });
    const spans = Array.from(dots.children) as HTMLElement[];
    expect(spans).toHaveLength(4);
    expect(spans[0].style.background).toBe('rgb(255, 0, 0)');
    expect(spans[1].style.background).toBe('var(--accent)');
  });
});
