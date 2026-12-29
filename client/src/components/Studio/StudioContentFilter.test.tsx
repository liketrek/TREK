import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { StudioContentFilter } from './StudioContentFilter';

it('keeps a long entry menu within the visible panel and lets the last entry be selected', () => {
  const entries = Array.from({ length: 13 }, (_, index) => ({
    id: index + 1,
    title: 'Day ' + (index + 1),
    story: null,
    location: null,
    date: null,
    lat: null,
    lng: null,
    mood: null,
    weather: null,
    pros: [],
    cons: [],
    photoIds: [index + 1],
  }));
  const pick = vi.fn();
  render(
    <aside className="st-panel">
      <StudioContentFilter
        source={{ entries, photos: [], photoEntries: {} }}
        filter={{ kind: 'all' }}
        setFilter={pick}
        admitted={entries.length}
        pageEntryId={null}
        t={(key) => key}
        locale="en"
      />
    </aside>
  );
  const toggle = screen.getByRole('button');
  const picker = toggle.closest('.st-picker');
  if (!picker) throw new Error('Missing photo filter picker');
  vi.spyOn(picker, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 250, 200, 30));
  vi.spyOn(screen.getByRole('complementary'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 220, 500));
  fireEvent.click(toggle);
  const menu = screen.getByRole('menu');
  expect(parseFloat(menu.style.maxHeight)).toBeGreaterThan(0);
  expect(parseFloat(menu.style.maxHeight)).toBeLessThanOrEqual(600 - 280 - 8);
  expect(getComputedStyle(menu).overflowY).toBe('auto');
  fireEvent.click(screen.getByRole('menuitemradio', { name: /Day 13/ }));
  expect(pick).toHaveBeenCalledWith({ kind: 'entry', id: 13 });
});
