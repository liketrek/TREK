// FE-ATLAS2-VIEWA-001 to FE-ATLAS2-VIEWA-012: the search pill over the globe.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildViewState } from '../../../tests/helpers/atlasViewState';
import AtlasGlobeSearch from './AtlasGlobeSearch';

const COUNTRY = { kind: 'country' as const, a2: 'FR', name: 'France' };
const REGION = { kind: 'region' as const, a2: 'DE', code: 'DE-BY', name: 'Bavaria', lon: 11, lat: 48 };
const PLACE = { name: 'Eiffel Tower', address: 'Champ de Mars, Paris', lat: 48.85, lng: 2.29 };

function input(): HTMLInputElement {
  return screen.getByRole('textbox', { name: 'atlas.globe.search' }) as HTMLInputElement;
}

describe('AtlasGlobeSearch', () => {
  it('FE-ATLAS2-VIEWA-001: shows the query, the slash hint and no list while nothing matches', () => {
    const s = buildViewState();
    render(<AtlasGlobeSearch s={s} />);
    expect(input()).toHaveAttribute('placeholder', 'atlas.globe.search');
    expect(screen.getByText('/')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-002: typing hands the text to setQuery and focusing loads the region search', () => {
    const s = buildViewState();
    render(<AtlasGlobeSearch s={s} />);
    fireEvent.focus(input());
    expect(s.loadRegionSearch).toHaveBeenCalledTimes(1);
    fireEvent.change(input(), { target: { value: 'fra' } });
    expect(s.setQuery).toHaveBeenCalledWith('fra');
  });

  it('FE-ATLAS2-VIEWA-003: a query shows the clear button, which empties it', () => {
    const s = buildViewState({ query: 'fra' });
    render(<AtlasGlobeSearch s={s} />);
    expect(input().value).toBe('fra');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(s.setQuery).toHaveBeenCalledWith('');
    expect(screen.queryByText('/')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-004: lists countries and regions, a region with its country, the first one active', () => {
    const s = buildViewState({ query: 'a', results: [COUNTRY, REGION] });
    render(<AtlasGlobeSearch s={s} />);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('France');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveTextContent('Bavaria');
    expect(options[1]).toHaveTextContent('Germany');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');
    expect(s.resolveName).toHaveBeenCalledWith('DE');
  });

  it('FE-ATLAS2-VIEWA-005: arrow keys move the active result and stop at both ends', () => {
    const s = buildViewState({ query: 'a', results: [COUNTRY, REGION] });
    render(<AtlasGlobeSearch s={s} />);
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('FE-ATLAS2-VIEWA-006: Enter picks the active result; hovering a row makes it active', () => {
    const s = buildViewState({ query: 'a', results: [COUNTRY, REGION] });
    render(<AtlasGlobeSearch s={s} />);
    fireEvent.mouseEnter(screen.getAllByRole('option')[1]);
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(s.pickResult).toHaveBeenCalledWith(REGION);
  });

  it('FE-ATLAS2-VIEWA-007: clicking a result picks it', () => {
    const s = buildViewState({ query: 'a', results: [COUNTRY] });
    render(<AtlasGlobeSearch s={s} />);
    fireEvent.mouseDown(screen.getByRole('option'));
    fireEvent.click(screen.getByRole('option'));
    expect(s.pickResult).toHaveBeenCalledWith(COUNTRY);
  });

  it('FE-ATLAS2-VIEWA-008: places show under their heading with address, and a click picks the place', () => {
    const s = buildViewState({
      query: 'eiffel',
      placeHits: [PLACE, { ...PLACE, lat: 1, lng: 2, address: null, name: 'Other' }],
    });
    render(<AtlasGlobeSearch s={s} />);
    expect(screen.getByText('atlas.searchPlaces')).toBeInTheDocument();
    expect(screen.getByText('Champ de Mars, Paris')).toBeInTheDocument();
    const rows = screen.getAllByRole('option');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('Other');
    fireEvent.click(rows[0]);
    expect(s.pickPlace).toHaveBeenCalledWith(PLACE);
  });

  it('FE-ATLAS2-VIEWA-009: Enter with no region or country result picks the first place', () => {
    const s = buildViewState({ query: 'eiffel', placeHits: [PLACE] });
    render(<AtlasGlobeSearch s={s} />);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(s.pickPlace).toHaveBeenCalledWith(PLACE);
    expect(s.pickResult).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWA-010: while places load the heading shows alone; Escape clears; Enter with nothing does nothing', () => {
    const s = buildViewState({ query: 'eif', placesLoading: true });
    render(<AtlasGlobeSearch s={s} />);
    expect(screen.getByRole('listbox')).toHaveTextContent('atlas.searchPlaces');
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(s.pickPlace).not.toHaveBeenCalled();
    expect(s.pickResult).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(s.setQuery).toHaveBeenCalledWith('');
  });

  it('FE-ATLAS2-VIEWA-011: "/" outside a field focuses the search, inside a field it does not', () => {
    const s = buildViewState();
    const { unmount } = render(
      <>
        <textarea aria-label="notes" />
        <AtlasGlobeSearch s={s} />
      </>
    );
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(input());
    const notes = screen.getByRole('textbox', { name: 'notes' });
    notes.focus();
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(notes);
    fireEvent.keyDown(window, { key: 'a' });
    expect(document.activeElement).toBe(notes);
    unmount();
  });

  it('FE-ATLAS2-VIEWA-012: a focus signal from outside focuses the field and a custom class is used', () => {
    const s = buildViewState();
    const { rerender, container } = render(<AtlasGlobeSearch s={s} className="phone-pos" focusSignal={0} />);
    expect(container.firstElementChild).toHaveClass('phone-pos');
    expect(document.activeElement).not.toBe(input());
    rerender(<AtlasGlobeSearch s={s} className="phone-pos" focusSignal={1} />);
    expect(document.activeElement).toBe(input());
  });
});
