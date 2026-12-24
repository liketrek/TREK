// FE-COMP-LIBFILTERBAR-001 to FE-COMP-LIBFILTERBAR-010
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import userEvent from '@testing-library/user-event';
import React from 'react';

import { render, screen, within } from '../../../tests/helpers/render';
import { useTranslation } from '../../i18n/TranslationContext';
import type { Category } from '../../types';
import LibraryFilterBar from './LibraryFilterBar';

const CATEGORIES = [
  { id: 3, name: 'Restaurant', color: '#E8843D', icon: 'Utensils' },
  { id: 5, name: 'Museum', color: null, icon: null },
] as unknown as Category[];

type Props = Omit<React.ComponentProps<typeof LibraryFilterBar>, 't'>;

function Harness(props: Props): React.ReactElement {
  const { t } = useTranslation();
  return <LibraryFilterBar {...props} t={t} />;
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    kind: 'all',
    counts: { all: 12, trip: 8, list: 5 },
    onKind: vi.fn(),
    status: 'all',
    onStatus: vi.fn(),
    categoryId: 'all',
    categories: CATEGORIES,
    onCategory: vi.fn(),
    sort: 'name',
    onSort: vi.fn(),
    ...over,
  };
  const view = render(<Harness {...props} />);
  const triggers = Array.from(view.container.querySelectorAll<HTMLButtonElement>('.col-filter-btn'));
  return { ...view, props, triggers };
}

const optionTexts = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('LibraryFilterBar', () => {
  it('FE-COMP-LIBFILTERBAR-001: shows where from, status, category and order, each at its default', () => {
    const { triggers } = setup();
    expect(triggers.map((b) => b.textContent)).toEqual(['All', 'All', 'All', 'Name (A–Z)']);
  });

  it('FE-COMP-LIBFILTERBAR-002: without categories there is no category filter', () => {
    const { triggers } = setup({ categories: [] });
    expect(triggers.map((b) => b.textContent)).toEqual(['All', 'All', 'Name (A–Z)']);
  });

  it('FE-COMP-LIBFILTERBAR-003: where from lists trips and lists with their counts and reports the pick', async () => {
    const user = userEvent.setup();
    const { triggers, props } = setup();
    await user.click(triggers[0]);
    expect(optionTexts()).toEqual(['All12', 'Trips8', 'Lists5']);
    await user.click(screen.getByRole('option', { name: /Trips/ }));
    expect(props.onKind).toHaveBeenCalledWith('trip');
  });

  it('FE-COMP-LIBFILTERBAR-004: status offers every list status and reports the pick', async () => {
    const user = userEvent.setup();
    const { triggers, props } = setup({ status: 'visited' });
    expect(triggers[1]).toHaveTextContent('Visited');
    await user.click(triggers[1]);
    expect(optionTexts()).toEqual(['All', 'Idea', 'Want to go', 'Visited', 'Want to revisit']);
    await user.click(screen.getByRole('option', { name: 'Want to go' }));
    expect(props.onStatus).toHaveBeenCalledWith('want');
  });

  it('FE-COMP-LIBFILTERBAR-005: category lists the categories by name and reports the id', async () => {
    const user = userEvent.setup();
    const { triggers, props } = setup({ categoryId: 3 });
    expect(triggers[2]).toHaveTextContent('Restaurant');
    await user.click(triggers[2]);
    expect(optionTexts()).toEqual(['All', 'Restaurant', 'Museum']);
    await user.click(screen.getByRole('option', { name: 'Museum' }));
    expect(props.onCategory).toHaveBeenCalledWith(5);
  });

  it('FE-COMP-LIBFILTERBAR-006: order switches between name, last changed and best rated', async () => {
    const user = userEvent.setup();
    const { triggers, props } = setup({ sort: 'updated' });
    expect(triggers[3]).toHaveTextContent('Last changed');
    await user.click(triggers[3]);
    expect(optionTexts()).toEqual(['Name (A–Z)', 'Last changed', 'Best rated']);
    await user.click(screen.getByRole('option', { name: 'Name (A–Z)' }));
    expect(props.onSort).toHaveBeenCalledWith('name');
  });

  it('FE-COMP-LIBFILTERBAR-007: the tag filter offers the tag names of the places and reports the picked name', async () => {
    const user = userEvent.setup();
    const onToggleTag = vi.fn();
    const { unmount } = setup({ tags: [{ name: 'Coffee', color: null }] });
    // Without a handler there is nothing to filter with.
    expect(screen.queryByRole('button', { name: /^Tags:/ })).toBeNull();
    unmount();

    setup({ tags: [{ name: 'Coffee', color: null }], tagNames: ['Coffee'], onToggleTag });
    await user.click(screen.getByRole('button', { name: 'Tags: Coffee' }));
    await user.click(screen.getByRole('option', { name: 'Coffee' }));
    expect(onToggleTag).toHaveBeenCalledWith('Coffee');
  });

  it('FE-COMP-LIBFILTERBAR-008: the rating filter offers all, then 5 down to 1 stars, and reports the floor', async () => {
    const user = userEvent.setup();
    const { unmount } = setup();
    // Without a handler there is no rating filter.
    expect(screen.queryByText('5+')).toBeNull();
    unmount();

    const onMinRating = vi.fn();
    const { triggers } = setup({ minRating: 4, onMinRating });
    expect(triggers[3]).toHaveTextContent('4+');
    await user.click(triggers[3]);
    expect(optionTexts()).toEqual(['All', '5+', '4+', '3+', '2+', '1+']);
    await user.click(screen.getByRole('option', { name: '2+' }));
    expect(onMinRating).toHaveBeenCalledWith(2);
  });

  it('FE-COMP-LIBFILTERBAR-010: every control has a name of its own while they all read "All"', () => {
    const { triggers } = setup({ minRating: 'all', onMinRating: vi.fn() });
    const names = triggers.map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual([
      'Places: All',
      'Status: All',
      'Category: All',
      expect.stringMatching(/rating: All$/i),
      'Sort: Name (A–Z)',
    ]);
  });

  // jsdom lays nothing out, so this reads the rules the page's stylesheet puts on the row.
  it('FE-COMP-LIBFILTERBAR-009: a full row wraps and never shortens the controls to make them fit', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/collections.css'), 'utf8');
    const style = document.head.appendChild(document.createElement('style'));
    style.textContent = css;
    try {
      const { container, triggers } = setup({ duplicates: 3, onDuplicates: vi.fn() });
      container.classList.add('trek-dash');
      const bar = triggers[0].closest('.col-filterbar');
      if (!bar) throw new Error('no filter bar');
      expect(getComputedStyle(bar).flexWrap).toBe('wrap');
      for (const trigger of triggers) {
        const label = trigger.querySelector('.col-filter-lbl');
        if (!label) throw new Error('no label');
        expect(getComputedStyle(label).maxWidth).toBe('220px');
      }
      // No width at which a label is hidden and only the icon is left.
      expect(css).not.toMatch(/@container[^{]*\{[^}]*\.col-filter-btn/);
    } finally {
      style.remove();
    }
  });
});
