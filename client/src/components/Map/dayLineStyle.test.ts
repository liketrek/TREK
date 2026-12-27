import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atZoom, LANE_SCALE, legLabelElement, LINE_SCALE, tourMarkHtml } from './dayLineStyle';
import type { DayLegLine } from './dayMapLines';

const css = readFileSync(resolve(process.cwd(), 'src/components/Map/dayLines.css'), 'utf8');
const LEG: Pick<DayLegLine, 'ends' | 'color' | 'mode' | 'time' | 'distance'> = {
  ends: [
    { kind: 'stop', name: '1' },
    { kind: 'stop', name: '2' },
  ],
  color: '#f97316',
  mode: 'driving',
  time: '5 min',
  distance: '2.9 km',
};
const label = (leg: Partial<typeof LEG> = {}) => legLabelElement({ ...LEG, ...leg }) as HTMLElement;

describe('dayLineStyle', () => {
  beforeEach(() => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
  });
  afterEach(() => {
    document.head.querySelector('style:last-of-type')?.remove();
    document.body.replaceChildren();
    delete document.documentElement.dataset.noTransparency;
  });
  const inside = (className: string, child: HTMLElement) => {
    const card = document.createElement('div');
    card.className = className;
    card.style.color = 'rgb(244, 244, 245)';
    card.append(child);
    document.body.append(card);
    return getComputedStyle(child);
  };

  it('FE-MAP-DAYSTYLE-001: the leg label reads in the colour of the Leaflet tooltip it stands in', () => {
    expect(inside('map-tooltip', label()).color).toBe('rgb(244, 244, 245)');
  });

  it('FE-MAP-DAYSTYLE-002: it is dark on the white GL popup and follows the theme once that is a themed card', () => {
    const style = inside('trek-map-popup', label());
    expect(style.color).toBe('rgb(17, 24, 39)');
    document.documentElement.style.setProperty('--text-primary', 'rgb(250, 250, 250)');
    document.documentElement.dataset.noTransparency = '';
    expect(style.color).toBe('rgb(250, 250, 250)');
    document.documentElement.style.removeProperty('--text-primary');
  });

  it('FE-MAP-DAYSTYLE-003: a tour mark is centred on its point without leaning on the text direction', () => {
    const mark = document.createElement('div');
    mark.innerHTML = tourMarkHtml({ lat: 1, lng: 2, name: null }, 'point', '#123456', (key) => key);
    document.body.append(mark);
    const dot = getComputedStyle(mark.querySelector('.trek-tour-mark__dot') as Element);
    expect(dot.inset).toBe('-12px');
    expect(dot.margin).toBe('auto');
    expect(dot.transform).not.toContain('translate');
  });

  it('FE-MAP-DAYSTYLE-004: the two ends keep their order around the arrow in a right to left language', () => {
    const card = label();
    expect((card.querySelector('.trek-leg-label__way') as HTMLElement).dir).toBe('ltr');
    expect([...card.querySelectorAll('.trek-leg-label__end')].map((end) => end.textContent)).toEqual(['1', '2']);
    expect(card.style.getPropertyValue('--leg')).toBe('#f97316');
  });

  it('FE-MAP-DAYSTYLE-005: a leg with neither ends nor figures has no label', () => {
    expect(legLabelElement({ ...LEG, ends: null, time: '', distance: '' })).toBeNull();
  });

  it('FE-MAP-DAYSTYLE-006: a hotel is a bed with its name for a screen reader, not a long name on the card', () => {
    const card = label({
      ends: [
        { kind: 'hotel', name: 'Casa <b>' },
        { kind: 'stop', name: '1' },
      ],
    });
    const bed = card.querySelector('.trek-leg-label__end') as HTMLElement;
    expect(bed.textContent).toBe('');
    expect(bed.querySelector('svg')).not.toBeNull();
    expect(bed.ariaLabel).toBe('Casa <b>');
  });

  it('FE-MAP-DAYSTYLE-007: the icon follows the mode, one of a plugin and an unknown one included', () => {
    const drawn = (mode: string) => label({ mode }).querySelector('.trek-leg-label__mode')?.innerHTML;
    expect(new Set(['driving', 'walking', 'cycling', 'plugin:ev/fast'].map(drawn)).size).toBe(4);
    expect(drawn('hovercraft')).toBe(drawn('driving'));
  });

  it('FE-MAP-DAYSTYLE-008: lines grow and lanes open as the map comes closer, and hold beyond the ends', () => {
    expect(atZoom(LINE_SCALE, 2)).toBe(0.45);
    expect(atZoom(LINE_SCALE, 9.5)).toBeCloseTo(0.525);
    expect(atZoom(LINE_SCALE, 20)).toBe(1);
    expect(atZoom(LANE_SCALE, 11)).toBe(0);
    expect(atZoom(LANE_SCALE, 12)).toBeCloseTo(0.375);
  });
});
