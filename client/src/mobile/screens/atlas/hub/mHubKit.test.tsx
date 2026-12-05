import { Flag, Globe2, Plane } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../../../../tests/helpers/render';
import { MHubAction, MHubDawarichEntry, MHubEmpty, MHubHero, MHubSection, MHubTiles } from './mHubKit';

describe('mHubKit', () => {
  it('FE-ATLAS2-MOBILE-001: the hero shows its figure, the unit and what sits under it', () => {
    render(
      <MHubHero value={42} unit="countries">
        <span>under the figure</span>
      </MHubHero>
    );
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('countries')).toBeInTheDocument();
    expect(screen.getByText('under the figure')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-002: a hero without unit or children renders the figure alone', () => {
    const { container } = render(<MHubHero value="7" />);
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(container.querySelector('.text-subtitle')).toBeNull();
    expect(container.querySelector('.mt-3\\.5')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-003: two across, an odd last tile takes the whole row and every tile keeps its symbol', () => {
    render(
      <MHubTiles
        tiles={[
          { Icon: Flag, value: 1, label: 'one' },
          { Icon: Globe2, value: 2, label: 'two' },
          { Icon: Plane, value: 3, label: 'three' },
        ]}
      />
    );
    const tile = (label: string) => screen.getByText(label).closest('div') as HTMLElement;
    expect(tile('three').className).toContain('col-span-2');
    expect(tile('one').className).not.toContain('col-span-2');
    expect(tile('one').querySelector('svg')).not.toBeNull();
  });

  it('FE-ATLAS2-MOBILE-004: an even count leaves no tile wide', () => {
    render(
      <MHubTiles
        tiles={[
          { Icon: Flag, value: 1, label: 'one' },
          { Icon: Globe2, value: 2, label: 'two' },
        ]}
      />
    );
    expect(screen.getByText('two').closest('div')?.className).not.toContain('col-span-2');
  });

  it('FE-ATLAS2-MOBILE-005: three across drops the symbols and shows value and label', () => {
    const { container } = render(
      <MHubTiles
        cols={3}
        tiles={[
          { Icon: Flag, value: '5 / 10', label: 'progress' },
          { Icon: Globe2, value: 4, label: 'to go' },
          { Icon: Plane, value: '1 / 3', label: 'holders' },
        ]}
      />
    );
    expect(container.firstElementChild?.className).toContain('grid-cols-3');
    expect(screen.getByText('5 / 10')).toBeInTheDocument();
    expect(screen.getByText('holders')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-006: a section shows its title, a meta of zero and its action', () => {
    render(
      <MHubSection title="Open" meta={0} action={<button type="button">more</button>}>
        <p>body</p>
      </MHubSection>
    );
    expect(screen.getByRole('heading', { name: 'Open' })).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'more' })).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-007: a section without meta renders no meta line', () => {
    const { container } = render(
      <MHubSection title="Done">
        <p>body</p>
      </MHubSection>
    );
    expect(container.querySelector('.tabular-nums')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-008: the empty state shows title, hint and its action', () => {
    render(<MHubEmpty Icon={Flag} title="Nothing yet" hint="Add one" action={<button type="button">add</button>} />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'add' })).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-009: the empty state without hint or action is the title alone', () => {
    render(<MHubEmpty Icon={Flag} title="Nothing yet" />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-010: the Dawarich entry names what it does and opens on a tap', () => {
    const onClick = vi.fn();
    render(<MHubDawarichEntry title="Countries from Dawarich" hint="Find them" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /Countries from Dawarich/ }));
    expect(screen.getByText('Find them')).toBeInTheDocument();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-011: the action runs on a tap and stays still when disabled', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <MHubAction Icon={Flag} onClick={onClick}>
        Save
      </MHubAction>
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.querySelector('svg')).not.toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    rerender(
      <MHubAction onClick={onClick} disabled>
        Save
      </MHubAction>
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' }).querySelector('svg')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
