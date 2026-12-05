// FE-MOB-COLLFILTERKIT-001 to FE-MOB-COLLFILTERKIT-004
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DropRow, EmptyNote } from '../../../../src/mobile/screens/collections/MCollFilterKit';
import { render, screen } from '../../../helpers/render';

describe('MCollFilterKit', () => {
  it('FE-MOB-COLLFILTERKIT-001: a dropdown row shows its icon, name and count and reports a tap', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<DropRow icon={<span data-testid="row-icon" />} label="Trips" count={6} on={false} onPick={onPick} />);
    const row = screen.getByRole('button', { name: /^Trips/ });
    expect(row).toHaveTextContent('Trips6');
    expect(screen.getByTestId('row-icon')).toBeInTheDocument();
    expect(row).not.toHaveClass('bg-m-ic');
    await user.click(row);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('FE-MOB-COLLFILTERKIT-002: the chosen row is marked, and a row without a count shows none', () => {
    render(<DropRow icon={null} label="Idea" on onPick={vi.fn()} />);
    const row = screen.getByRole('button', { name: 'Idea' });
    expect(row).toHaveClass('bg-m-ic');
    expect(row).toHaveTextContent(/^Idea$/);
  });

  it('FE-MOB-COLLFILTERKIT-003: the empty note with a scene shows the mascot above its title', () => {
    const { container } = render(<EmptyNote scene="search" title="No matches" />);
    expect(screen.getByText('No matches')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('FE-MOB-COLLFILTERKIT-004: without a scene the empty note shows its icon instead', () => {
    const { container } = render(<EmptyNote icon={<span data-testid="note-icon" />} title="Nothing here" />);
    expect(screen.getByTestId('note-icon')).toBeInTheDocument();
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });
});
