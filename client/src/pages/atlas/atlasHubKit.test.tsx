// FE-ATLAS2-VIEWB-001 to FE-ATLAS2-VIEWB-014: the building blocks of the Atlas hub tabs.
import { fireEvent, render, screen } from '@testing-library/react';
import { Flag, MapPin, Star } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import {
  HUB_CARD,
  HubBar,
  HubDawarichEntry,
  HubEmpty,
  HubGhost,
  HubGlow,
  HubHero,
  HubIconButton,
  HubPill,
  HubPrimary,
  HubRow,
  HubRows,
  HubSection,
  HubTiles,
} from './atlasHubKit';

function bar(container: HTMLElement): HTMLElement {
  const inner = container.firstElementChild?.firstElementChild;
  if (!(inner instanceof HTMLElement)) throw new Error('no bar');
  return inner;
}

describe('atlasHubKit', () => {
  it('FE-ATLAS2-VIEWB-001: HubGlow paints the accent by default and a given colour otherwise', () => {
    const { container, rerender } = render(<HubGlow />);
    const glow = container.firstElementChild as HTMLElement;
    expect(glow).toHaveAttribute('aria-hidden', 'true');
    expect(glow.style.background).toContain('var(--accent)');
    rerender(<HubGlow color="var(--warning)" />);
    expect((container.firstElementChild as HTMLElement).style.background).toContain('var(--warning)');
  });

  it('FE-ATLAS2-VIEWB-002: HubHero shows the figure, its unit and what explains it', () => {
    const { container } = render(
      <HubHero value={42} unit="countries" className="extra">
        <span>explained</span>
      </HubHero>
    );
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('countries')).toBeInTheDocument();
    expect(screen.getByText('explained')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('extra');
    expect(container.firstElementChild?.className).toContain(HUB_CARD);
  });

  it('FE-ATLAS2-VIEWB-003: HubHero without unit or children renders only the figure', () => {
    const { container } = render(<HubHero value="7" />);
    expect(screen.getByText('7')).toBeInTheDocument();
    // The glow and the figure row, nothing beneath.
    expect(container.firstElementChild?.children).toHaveLength(2);
  });

  it('FE-ATLAS2-VIEWB-004: HubBar clamps its share between 0 and 100 percent', () => {
    const half = render(<HubBar share={0.5} />);
    expect(bar(half.container).style.width).toBe('50%');
    expect(bar(half.container).className).toContain('bg-accent');
    half.unmount();
    const over = render(<HubBar share={3} />);
    expect(bar(over.container).style.width).toBe('100%');
    over.unmount();
    const under = render(<HubBar share={-1} color="red" />);
    expect(bar(under.container).style.width).toBe('0%');
    expect(bar(under.container).className).not.toContain('bg-accent');
    expect(bar(under.container).style.background).toBe('red');
  });

  it('FE-ATLAS2-VIEWB-005: HubTiles draws one tile per figure with its label', () => {
    const { container } = render(
      <HubTiles
        cols="grid-cols-3"
        className="wide"
        tiles={[
          { Icon: Flag, value: 3, label: 'Flags' },
          { Icon: MapPin, value: 12, label: 'Pins' },
        ]}
      />
    );
    expect(screen.getByText('Flags')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('grid-cols-3');
    expect(container.firstElementChild?.className).toContain('wide');
    expect(container.firstElementChild?.children).toHaveLength(2);
  });

  it('FE-ATLAS2-VIEWB-006: HubSection shows its title, count and action, and leaves the count out when absent', () => {
    const { rerender } = render(
      <HubSection title="Ranking" meta={5} action={<button type="button">Go</button>}>
        <p>body</p>
      </HubSection>
    );
    expect(screen.getByRole('heading', { name: 'Ranking' })).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
    rerender(
      <HubSection title="Ranking">
        <p>body</p>
      </HubSection>
    );
    expect(screen.queryByText('5')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-007: HubRows and HubRow build a list, a muted row is dimmed', () => {
    render(
      <HubRows>
        <HubRow>first</HubRow>
        <HubRow muted className="mine">
          second
        </HubRow>
      </HubRows>
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0].className).not.toContain('opacity-70');
    expect(items[1].className).toContain('opacity-70');
    expect(items[1].className).toContain('mine');
  });

  it('FE-ATLAS2-VIEWB-008: HubIconButton is labelled, clicks through and turns red on hover when dangerous', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <HubIconButton label="Delete" onClick={onClick}>
        x
      </HubIconButton>
    );
    const btn = screen.getByRole('button', { name: 'Delete' });
    expect(btn).toHaveAttribute('title', 'Delete');
    expect(btn.className).toContain('hover:text-content');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <HubIconButton label="Delete" onClick={onClick} danger>
        x
      </HubIconButton>
    );
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('hover:text-danger');
  });

  it('FE-ATLAS2-VIEWB-009: HubPill takes a tone as its text colour', () => {
    render(<HubPill tone="rgb(1, 2, 3)">Apr 2027</HubPill>);
    expect(screen.getByText('Apr 2027').style.color).toBe('rgb(1, 2, 3)');
  });

  it('FE-ATLAS2-VIEWB-010: HubEmpty shows what is missing, the hint and the action', () => {
    const { rerender } = render(
      <HubEmpty Icon={Star} title="Nothing yet" hint="Add one" action={<button type="button">Add</button>} />
    );
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    rerender(<HubEmpty Icon={Star} title="Nothing yet" />);
    expect(screen.queryByText('Add one')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-011: HubDawarichEntry shows the logo, title and hint and opens on click', () => {
    const onClick = vi.fn();
    const { container } = render(
      <HubDawarichEntry title="Dawarich" hint="Your recorded countries" onClick={onClick} />
    );
    expect(screen.getByText('Dawarich')).toBeInTheDocument();
    expect(screen.getByText('Your recorded countries')).toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/brands/dawarich.svg');
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWB-012: HubPrimary carries its icon, stays a button by default and does nothing disabled', () => {
    const onClick = vi.fn();
    const { container, rerender } = render(
      <HubPrimary Icon={Star} onClick={onClick}>
        Save
      </HubPrimary>
    );
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(container.querySelector('svg')).not.toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <HubPrimary disabled onClick={onClick} type="submit">
        Save
      </HubPrimary>
    );
    const disabled = screen.getByRole('button', { name: 'Save' });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAttribute('type', 'submit');
    expect(container.querySelector('svg')).toBeNull();
    fireEvent.click(disabled);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWB-013: HubGhost clicks through, with and without an icon', () => {
    const onClick = vi.fn();
    const { container, rerender } = render(<HubGhost onClick={onClick}>Change</HubGhost>);
    expect(container.querySelector('svg')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <HubGhost onClick={onClick} Icon={Star}>
        Change
      </HubGhost>
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('FE-ATLAS2-VIEWB-014: HubTiles with the default columns lays out two then four', () => {
    const { container } = render(<HubTiles tiles={[{ Icon: Flag, value: 1, label: 'One' }]} />);
    expect(container.firstElementChild?.className).toContain('grid-cols-2 sm:grid-cols-4');
  });
});
