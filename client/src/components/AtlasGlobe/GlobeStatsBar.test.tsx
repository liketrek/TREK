// FE-ATLAS2-VIEWB-020 to FE-ATLAS2-VIEWB-029: the globe's stat cards, the medal and the Dawarich mark.
import { fireEvent, render, screen } from '@testing-library/react';
import type { BadgeMotif } from '@trek/shared';
import { Flag, Globe } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import BadgeMedal from './BadgeMedal';
import DawarichMark from './DawarichMark';
import GlobeStatsBar from './GlobeStatsBar';

describe('GlobeStatsBar', () => {
  it('FE-ATLAS2-VIEWB-020: a stat with an action is a button, one without is plain', () => {
    const onClick = vi.fn();
    const { container } = render(
      <GlobeStatsBar
        stats={[
          { key: 'countries', icon: Flag, value: 12, label: 'Countries', onClick },
          { key: 'continents', icon: Globe, value: 3, label: 'Continents' },
        ]}
      />
    );
    const btn = screen.getByRole('button');
    expect(btn).toHaveTextContent('12');
    expect(btn).toHaveTextContent('Countries');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Continents').closest('button')).toBeNull();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('bottom-[22px]');
  });

  it('FE-ATLAS2-VIEWB-021: the bar takes a caller position instead of the corner', () => {
    const { container } = render(<GlobeStatsBar stats={[]} className="end-0 top-0" />);
    expect(container.firstElementChild?.className).toContain('end-0 top-0');
    expect(container.firstElementChild?.className).not.toContain('bottom-[22px]');
    expect(container.firstElementChild?.children).toHaveLength(0);
  });
});

describe('BadgeMedal', () => {
  it('FE-ATLAS2-VIEWB-022: an earned medal has a full ring and its gradients are named after its id', () => {
    const { container } = render(<BadgeMedal id="x1" motif="first" tier="gold" earned />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '92');
    expect(svg).toHaveAttribute('height', '104');
    expect(container.querySelector('#bm-x1-r')).not.toBeNull();
    const hex = container.querySelector('polygon');
    expect(hex).toHaveAttribute('stroke-width', '5');
    expect(hex).toHaveAttribute('stroke-opacity', '1');
    expect(hex).not.toHaveAttribute('stroke-dasharray');
    // No progress ring on an earned medal.
    expect(container.querySelectorAll('polygon')).toHaveLength(2);
    expect(container.querySelector('g')).toHaveAttribute('opacity', '1');
  });

  it('FE-ATLAS2-VIEWB-023: a medal not yet earned is dashed, dim and draws its progress', () => {
    const { container } = render(
      <BadgeMedal id="p" motif="countries" tier="bronze" earned={false} progress={0.42} size={46} />
    );
    const polys = container.querySelectorAll('polygon');
    expect(polys).toHaveLength(3);
    expect(polys[0]).toHaveAttribute('stroke-dasharray', '4 3');
    expect(polys[0]).toHaveAttribute('stroke-width', '2');
    expect(polys[2]).toHaveAttribute('stroke-dasharray', '42 100');
    expect(container.querySelector('g')).toHaveAttribute('opacity', '0.38');
    expect(container.querySelector('svg')).toHaveAttribute('width', '46');
    expect(container.querySelector('svg')).toHaveAttribute('height', '52');
  });

  it('FE-ATLAS2-VIEWB-024: a medal not earned and without progress draws no progress ring', () => {
    const { container } = render(<BadgeMedal id="z" motif="moon" tier="silver" earned={false} />);
    expect(container.querySelectorAll('polygon')).toHaveLength(2);
  });

  it('FE-ATLAS2-VIEWB-025: the seven-continents motif lights seven points', () => {
    const { container } = render(<BadgeMedal id="s" motif="seven" tier="aurora" earned />);
    expect(container.querySelectorAll('circle[r="2.4"]')).toHaveLength(7);
  });

  it('FE-ATLAS2-VIEWB-026: a stepped medal carries its label, smaller the longer it is', () => {
    const sizes: Array<[string, string]> = [
      ['5', '15'],
      ['100', '13'],
      ['3/12', '11'],
    ];
    for (const [label, size] of sizes) {
      const { container, unmount } = render(<BadgeMedal id="l" motif="countries" tier="gold" earned label={label} />);
      const text = container.querySelector('text');
      expect(text).toHaveTextContent(label);
      expect(text).toHaveAttribute('font-size', size);
      unmount();
    }
  });

  it('FE-ATLAS2-VIEWB-027: a back side replaces the motif', () => {
    const { container } = render(
      <BadgeMedal id="b" motif="countries" tier="gold" earned label="5" back={<text data-testid="back">B</text>} />
    );
    expect(screen.getByTestId('back')).toBeInTheDocument();
    expect(container.querySelectorAll('text')).toHaveLength(1);
  });

  it('FE-ATLAS2-VIEWB-028: every motif draws a symbol', () => {
    const motifs: BadgeMotif[] = [
      'first',
      'countries',
      'continents',
      'region',
      'earth',
      'moon',
      'flights',
      'longhaul',
      'airports',
      'dateline',
      'equator',
      'hemispheres',
      'tropics',
      'polar',
      'streak',
      'burst',
      'wish',
      'islands',
    ];
    for (const motif of motifs) {
      const { container, unmount } = render(<BadgeMedal id={motif} motif={motif} tier="bronze" earned />);
      // The lucide symbol is an svg nested in the medal's own.
      expect(container.querySelectorAll('svg').length).toBeGreaterThan(1);
      unmount();
    }
  });
});

describe('DawarichMark', () => {
  it('FE-ATLAS2-VIEWB-029: the mark sits two pixels larger than the icon size it stands for', () => {
    const { container, rerender } = render(<DawarichMark />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.width).toBe('18px');
    expect(container.querySelector('img')).toHaveAttribute('width', '18');
    rerender(<DawarichMark size={30} />);
    expect((container.firstElementChild as HTMLElement).style.height).toBe('32px');
    expect(container.querySelector('img')).toHaveAttribute('src', '/brands/dawarich.svg');
  });
});
