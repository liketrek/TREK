import { fireEvent, screen } from '@testing-library/react';
import { MapContainer } from 'react-leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '../../../tests/helpers/render';
import { useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { DayLegLines, DayTourLines } from './DayLinesLeaflet';
import { DIMMED, LEG_LINE, RIM } from './dayLineStyle';
import type { DayLegLine, DayTourTrack } from './dayMapLines';

const line: [number, number][] = [
  [32.65, -16.95],
  [32.66, -16.94],
  [32.67, -16.93],
];
const leg = (key: string, walks = false): DayLegLine => ({
  key,
  walks,
  sections: [{ coords: key === 'b' ? [...line].reverse() : line, lane: 1 }],
  ends: [
    { kind: 'stop', name: '1' },
    { kind: 'stop', name: '2' },
  ],
  color: '#0a84ff',
  mode: 'driving',
  time: '5 min',
  distance: '',
});
const tour: DayTourTrack = {
  placeId: 7,
  color: '#123456',
  sections: [{ coords: line, lane: 1 }],
  turn: { lat: 32.67, lng: -16.93, name: null },
  points: [{ lat: 32.66, lng: -16.94, name: '<b>Hut</b>' }],
};

function show(children: React.ReactNode, zoom = 14) {
  return render(
    <MapContainer center={[32.66, -16.94]} zoom={zoom} zoomAnimation={false}>
      {children}
    </MapContainer>
  ).container;
}
const drawn = (container: HTMLElement) =>
  [...container.querySelectorAll<SVGPathElement>(`path[stroke="${LEG_LINE}"]`)].map((path) =>
    path.getAttribute('stroke-opacity')
  );

beforeEach(() => {
  useRouteLegFocusStore.setState({ hovered: null, pinned: null });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

describe('DayLinesLeaflet', () => {
  it('FE-MAP-DAYLEAF-001: draws the two ways of a road apart, with arrows along them', () => {
    const container = show(<DayLegLines legs={[leg('a'), leg('b')]} />);
    const paths = [...container.querySelectorAll(`path[stroke="${LEG_LINE}"]`)].map((path) => path.getAttribute('d'));
    expect(paths).toHaveLength(2);
    expect(paths[0]).not.toBe(paths[1]);
    expect(container.querySelectorAll('.leaflet-marker-icon svg').length).toBeGreaterThan(1);
  });

  it('FE-MAP-DAYLEAF-002: leaves the arrows out while the map is too far out to part the lanes', () => {
    const container = show(<DayLegLines legs={[leg('a')]} />, 9);
    expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(0);
  });

  it('FE-MAP-DAYLEAF-003: fades every other leg and draws the one looked at last; a leg not drawn changes nothing', () => {
    const container = show(<DayLegLines legs={[leg('a'), leg('b', true)]} />);
    act(() => useRouteLegFocusStore.getState().setHovered('a'));
    expect(drawn(container)).toEqual([String(DIMMED), '1']);
    act(() => useRouteLegFocusStore.getState().setHovered('elsewhere'));
    expect(drawn(container)).toEqual(['1', '1']);
  });

  it('FE-MAP-DAYLEAF-008: a faded leg gives up its rim and its arrows', () => {
    const container = show(<DayLegLines legs={[leg('a'), leg('b')]} />);
    const rims = () => container.querySelectorAll(`path[stroke="${RIM}"]`).length;
    const arrows = () => container.querySelectorAll('.leaflet-marker-icon').length;
    const all = arrows();
    expect(rims()).toBe(2);
    act(() => useRouteLegFocusStore.getState().setHovered('a'));
    expect(rims()).toBe(1);
    expect(arrows()).toBeLessThan(all);
  });

  it('FE-MAP-DAYLEAF-009: draws each leg in its own colour, thinner the further out the map is', () => {
    const colored = [leg('a'), { ...leg('b', true), color: '#f97316' }];
    const width = (container: HTMLElement) =>
      Number(container.querySelector('path[stroke="#f97316"]')?.getAttribute('stroke-width'));
    const near = width(show(<DayLegLines legs={colored} />, 17));
    const far = width(show(<DayLegLines legs={colored} />, 9));
    expect(near).toBe(4);
    expect(far).toBeLessThan(near / 2);
  });

  it('FE-MAP-DAYLEAF-004: a click keeps the leg and shows its figures, a second one lets go', () => {
    const container = show(<DayLegLines legs={[leg('a')]} />);
    const band = container.querySelector('path.leaflet-interactive') as SVGPathElement;
    fireEvent.click(band, { clientX: 5, clientY: 5 });
    expect(useRouteLegFocusStore.getState().pinned).toBe('a');
    expect(container.querySelector('.trek-leg-label')?.textContent).toBe('125 min');
    fireEvent.click(band, { clientX: 5, clientY: 5 });
    expect(useRouteLegFocusStore.getState().pinned).toBeNull();
    expect(container.querySelector('.trek-leg-label')).toBeNull();
  });

  it('FE-MAP-DAYLEAF-007: a kept leg follows its new figures, and is let go with its card once another day is drawn', () => {
    const on = (legs: DayLegLine[]) => (
      <MapContainer center={[32.66, -16.94]} zoom={14} zoomAnimation={false}>
        <DayLegLines legs={legs} />
      </MapContainer>
    );
    const { container, rerender } = render(on([leg('a')]));
    fireEvent.click(container.querySelector('path.leaflet-interactive') as SVGPathElement, { clientX: 5, clientY: 5 });
    rerender(on([{ ...leg('a'), time: '20 min' }]));
    expect(container.querySelector('.trek-leg-label')?.textContent).toBe('1220 min');
    rerender(on([{ ...leg('a'), ends: null, time: '' }]));
    expect(container.querySelector('.trek-leg-label')).toBeNull();
    expect(useRouteLegFocusStore.getState().pinned).toBe('a');
    rerender(on([leg('b')]));
    expect(useRouteLegFocusStore.getState().pinned).toBeNull();
  });

  it('FE-MAP-DAYLEAF-005: names a tour’s points and its turn close up, or at any zoom once it is picked', () => {
    show(<DayTourLines tours={[tour]} selectedPlaceId={null} />, 14);
    expect(screen.getByText('<b>Hut</b>')).toBeInTheDocument();
    expect(screen.getByText('Turnaround')).toBeInTheDocument();
  });

  it('FE-MAP-DAYLEAF-006: keeps them back further out until the tour is picked', () => {
    const { unmount } = render(
      <MapContainer center={[32.66, -16.94]} zoom={12}>
        <DayTourLines tours={[tour]} selectedPlaceId={null} />
      </MapContainer>
    );
    expect(screen.queryByText('Turnaround')).toBeNull();
    unmount();
    show(<DayTourLines tours={[tour]} selectedPlaceId={7} />, 12);
    expect(screen.getByText('Turnaround')).toBeInTheDocument();
  });
});
