// FE-COMP-FILTERDROPDOWN-001 to FE-COMP-FILTERDROPDOWN-008
import userEvent from '@testing-library/user-event';

import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import FilterDropdown, { type FilterOption } from './FilterDropdown';

const OPTIONS: FilterOption[] = [
  { key: 'all', label: 'Everything', count: 12 },
  { key: 'trip', label: 'Trips', icon: <span data-testid="trip-icon" />, count: 8 },
  { key: 3, label: 'Food' },
];

function setup(current: string | number = 'all') {
  const onSelect = vi.fn<(key: string | number) => void>();
  const view = render(
    <FilterDropdown
      label="Show"
      current={current}
      options={OPTIONS}
      onSelect={onSelect}
      lead={<span data-testid="lead" />}
    />
  );
  const trigger = view.container.querySelector('.col-filter-btn');
  if (!(trigger instanceof HTMLButtonElement)) throw new Error('no trigger');
  return { ...view, onSelect, trigger };
}

describe('FilterDropdown', () => {
  it('FE-COMP-FILTERDROPDOWN-001: the trigger names the current option', () => {
    const { trigger } = setup();
    expect(trigger).toHaveTextContent('Everything');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(within(trigger).getByTestId('lead')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('FE-COMP-FILTERDROPDOWN-002: a chosen option shows its own icon', () => {
    const { trigger } = setup('trip');
    expect(trigger).toHaveTextContent('Trips');
    expect(within(trigger).getByTestId('trip-icon')).toBeInTheDocument();
    expect(within(trigger).queryByTestId('lead')).not.toBeInTheDocument();
  });

  it('FE-COMP-FILTERDROPDOWN-003: an unknown current value falls back to the first option', () => {
    const { trigger } = setup('gone');
    expect(trigger).toHaveTextContent('Everything');
  });

  it('FE-COMP-FILTERDROPDOWN-004: opening lists every option with its count and the current one selected', async () => {
    const user = userEvent.setup();
    const { trigger } = setup(3);
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Everything12', 'Trips8', 'Food']);
    expect(options[2]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');
  });

  it('FE-COMP-FILTERDROPDOWN-005: picking an option reports its key and closes the list', async () => {
    const user = userEvent.setup();
    const { trigger, onSelect } = setup();
    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: /Food/ }));
    expect(onSelect).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('FE-COMP-FILTERDROPDOWN-006: Escape and a press outside close it, the trigger toggles it', async () => {
    const user = userEvent.setup();
    const { trigger, onSelect } = setup();
    await user.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(trigger);
    await user.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('FE-COMP-FILTERDROPDOWN-007: another key and a press inside leave it open', async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger);
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('FE-COMP-FILTERDROPDOWN-008: the name and the tooltip say what is filtered, not only the value', async () => {
    const user = userEvent.setup();
    const { trigger } = setup('trip');
    expect(trigger).toHaveAccessibleName('Show: Trips');
    expect(trigger).toHaveAttribute('title', 'Show: Trips');
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toHaveAccessibleName('Show');
  });
});
