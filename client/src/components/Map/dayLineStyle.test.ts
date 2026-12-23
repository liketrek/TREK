import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { legLabelElement, tourMarkHtml } from './dayLineStyle';

const css = readFileSync(resolve(process.cwd(), 'src/components/Map/dayLines.css'), 'utf8');
const label = () => legLabelElement({ ends: ['1', '2'], detail: '5 min' }) as HTMLElement;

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
    const title = legLabelElement({ ends: ['מלון', '1'], detail: '' })?.querySelector('strong');
    expect(title?.dir).toBe('ltr');
    expect(title?.textContent).toBe('מלון → 1');
    expect([...(title?.querySelectorAll('bdi') ?? [])].map((end) => end.textContent)).toEqual(['מלון', '1']);
  });

  it('FE-MAP-DAYSTYLE-005: a leg with neither ends nor figures has no label', () => {
    expect(legLabelElement({ ends: null, detail: '' })).toBeNull();
  });
});
