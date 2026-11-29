// FE-COMP-LOCSEARCH-001 to FE-COMP-LOCSEARCH-004: the position search behind the
// "find the position" rows of the saved place editors (#2837).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { searchMapSpots } from '../../repo/mapMatchRepo';
import { useLocationSearch } from './useLocationSearch';

vi.mock('../../repo/mapMatchRepo', () => ({ searchMapSpots: vi.fn() }));
vi.mock('../../hooks/usePlaceLanguage', () => ({ usePlaceLanguage: () => 'de' }));

const SPOT = { lat: 35.66, lng: 139.7, label: 'Kissa Sakaiki, Shibuya', address: 'Shibuya' };

beforeEach(() => {
  vi.mocked(searchMapSpots).mockReset();
});

describe('useLocationSearch', () => {
  it('FE-COMP-LOCSEARCH-001: searches in the place language and lists the hits', async () => {
    vi.mocked(searchMapSpots).mockResolvedValue([SPOT]);
    const { result } = renderHook(() => useLocationSearch(vi.fn()));
    act(() => result.current.setQuery('kissa'));
    await act(() => result.current.search());
    expect(searchMapSpots).toHaveBeenCalledWith('kissa', 'de');
    expect(result.current.results).toEqual([SPOT]);
    expect(result.current.noResults).toBe(false);
    expect(result.current.searching).toBe(false);
  });

  it('FE-COMP-LOCSEARCH-002: a blank query asks nothing', async () => {
    const { result } = renderHook(() => useLocationSearch(vi.fn()));
    act(() => result.current.setQuery('   '));
    await act(() => result.current.search());
    expect(searchMapSpots).not.toHaveBeenCalled();
  });

  it('FE-COMP-LOCSEARCH-003: no hits and a failed search both say there was nothing', async () => {
    vi.mocked(searchMapSpots).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('down'));
    const { result } = renderHook(() => useLocationSearch(vi.fn()));
    act(() => result.current.setQuery('nowhere'));
    await act(() => result.current.search());
    expect(result.current.noResults).toBe(true);
    await act(() => result.current.search());
    expect(result.current.noResults).toBe(true);
    expect(result.current.results).toEqual([]);
  });

  it('FE-COMP-LOCSEARCH-004: a pick hands the spot over and clears the search', async () => {
    vi.mocked(searchMapSpots).mockResolvedValue([SPOT]);
    const onPick = vi.fn();
    const { result } = renderHook(() => useLocationSearch(onPick));
    act(() => result.current.setQuery('kissa'));
    await act(() => result.current.search());
    act(() => result.current.pick(SPOT));
    expect(onPick).toHaveBeenCalledWith(SPOT);
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
  });
});
