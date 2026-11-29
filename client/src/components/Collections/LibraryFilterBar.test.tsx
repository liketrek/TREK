// FE-COMP-LIBFILTERBAR-001 to FE-COMP-LIBFILTERBAR-006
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

  it('FE-COMP-LIBFILTERBAR-006: order switches between name and last changed', async () => {
    const user = userEvent.setup();
    const { triggers, props } = setup({ sort: 'updated' });
    expect(triggers[3]).toHaveTextContent('Last changed');
    await user.click(triggers[3]);
    expect(optionTexts()).toEqual(['Name (A–Z)', 'Last changed']);
    await user.click(screen.getByRole('option', { name: 'Name (A–Z)' }));
    expect(props.onSort).toHaveBeenCalledWith('name');
  });
});
