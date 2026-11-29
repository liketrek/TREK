// FE-COMP-CATTILEMENU-001 to FE-COMP-CATTILEMENU-007
import userEvent from '@testing-library/user-event';
import React from 'react';

import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import { useTranslation } from '../../i18n/TranslationContext';
import type { Category } from '../../types';
import CategoryTileMenu from './CategoryTileMenu';

const CATEGORIES = [
  { id: 3, name: 'Restaurant', color: '#E8843D', icon: 'Utensils' },
  { id: 5, name: 'Museum', color: null, icon: null },
] as unknown as Category[];

type Props = Omit<React.ComponentProps<typeof CategoryTileMenu>, 't' | 'categories' | 'onChange'>;

function Harness(props: Props & { onChange: (id: number | null) => void }): React.ReactElement {
  const { t } = useTranslation();
  return <CategoryTileMenu categories={CATEGORIES} {...props} t={t} />;
}

function setup(props: Partial<Props> = {}) {
  const onChange = vi.fn<(id: number | null) => void>();
  render(<Harness value={null} {...props} onChange={onChange} />);
  return { onChange };
}

describe('CategoryTileMenu', () => {
  it('FE-COMP-CATTILEMENU-001: without a category the tile says so and is closed', () => {
    setup();
    const tile = screen.getByRole('button', { name: 'Category: No category' });
    expect(tile).toHaveAttribute('aria-expanded', 'false');
    expect(tile).toHaveAttribute('title', 'Category: No category');
    expect(tile).toHaveStyle({ width: '46px', height: '46px' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('FE-COMP-CATTILEMENU-002: a category names itself on the tile in the size asked for', () => {
    setup({ value: 3, size: 40 });
    const tile = screen.getByRole('button', { name: 'Category: Restaurant' });
    expect(tile).toHaveStyle({ width: '40px', height: '40px' });
    expect(tile).not.toHaveClass('bg-surface-card');
  });

  it('FE-COMP-CATTILEMENU-003: a value with no category behind it reads as none', () => {
    setup({ value: 99 });
    expect(screen.getByRole('button', { name: 'Category: No category' })).toHaveClass('bg-surface-card');
  });

  it('FE-COMP-CATTILEMENU-004: the list offers "No category" and every category, the current one selected', async () => {
    const user = userEvent.setup();
    setup({ value: 5 });
    await user.click(screen.getByRole('button', { name: 'Category: Museum' }));
    const list = screen.getByRole('listbox', { name: 'Category' });
    const options = within(list).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['No category', 'Restaurant', 'Museum']);
    expect(options[2]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');
  });

  it('FE-COMP-CATTILEMENU-005: picking a category or none reports it and closes the list', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ value: 3 });
    const tile = screen.getByRole('button', { name: 'Category: Restaurant' });

    await user.click(tile);
    await user.click(screen.getByRole('option', { name: 'Museum' }));
    expect(onChange).toHaveBeenLastCalledWith(5);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(tile);
    await user.click(screen.getByRole('option', { name: 'No category' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('FE-COMP-CATTILEMENU-006: Escape closes the list and goes no further, so the dialog around it stays', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Category: No category' }));
    const outer = vi.fn();
    document.body.addEventListener('keydown', outer);

    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(outer).not.toHaveBeenCalled();
    document.body.removeEventListener('keydown', outer);
  });

  it('FE-COMP-CATTILEMENU-007: a press outside closes it, a press inside and other keys do not', async () => {
    const user = userEvent.setup();
    setup();
    const tile = screen.getByRole('button', { name: 'Category: No category' });
    await user.click(tile);
    fireEvent.mouseDown(screen.getByRole('listbox'));
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(tile).toHaveAttribute('aria-expanded', 'false');
  });
});
