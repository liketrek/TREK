// FE-COMP-PLACEORDER-001 to FE-COMP-PLACEORDER-005: the list's own order (#1457).
import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { movePlace, stepPlace, usePlaceReorder } from './usePlaceReorder';

const drag = (over: Partial<React.DragEvent<HTMLElement>> = {}) =>
  ({
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer: { setData: vi.fn(), effectAllowed: '', dropEffect: '' },
    clientY: 0,
    currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 40 }) },
    ...over,
  }) as unknown as React.DragEvent<HTMLElement>;

describe('moving places in a list', () => {
  it('FE-COMP-PLACEORDER-001: drops a place before or after another, and leaves a no-op alone', () => {
    expect(movePlace([1, 2, 3, 4], 4, 2, 'before')).toEqual([1, 4, 2, 3]);
    expect(movePlace([1, 2, 3, 4], 1, 3, 'after')).toEqual([2, 3, 1, 4]);
    expect(movePlace([1, 2, 3], 2, 2, 'after')).toEqual([1, 2, 3]);
    expect(movePlace([1, 2, 3], 9, 2, 'after')).toEqual([1, 2, 3]);
  });

  it('FE-COMP-PLACEORDER-002: steps one up or down and stops at either end', () => {
    expect(stepPlace([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
    expect(stepPlace([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
    expect(stepPlace([1, 2, 3], 1, -1)).toEqual([1, 2, 3]);
    expect(stepPlace([1, 2, 3], 3, 1)).toEqual([1, 2, 3]);
  });
});

describe('usePlaceReorder', () => {
  it('FE-COMP-PLACEORDER-003: a drag onto the lower half of a row lands after it and commits the whole order', () => {
    const onCommit = vi.fn();
    const { result } = renderHook(() => usePlaceReorder([1, 2, 3], true, onCommit));
    act(() => (result.current.handleProps(1) as { onDragStart: (e: React.DragEvent) => void }).onDragStart(drag()));
    expect(result.current.dragId).toBe(1);
    const row = () =>
      result.current.rowProps(3) as {
        onDragOver: (e: React.DragEvent<HTMLElement>) => void;
        onDrop: (e: React.DragEvent) => void;
      };
    act(() => row().onDragOver(drag({ clientY: 30 })));
    expect(result.current.dropSide(3)).toBe('after');
    expect(result.current.dropSide(1)).toBeNull();
    act(() => row().onDrop(drag()));
    expect(onCommit).toHaveBeenCalledWith([2, 3, 1]);
    expect(result.current.dragId).toBeNull();
  });

  it('FE-COMP-PLACEORDER-004: the arrow keys move a place, a step past the end commits nothing', () => {
    const onCommit = vi.fn();
    const { result } = renderHook(() => usePlaceReorder([1, 2, 3], true, onCommit));
    const key = (k: string) => ({ key: k, preventDefault: vi.fn() }) as unknown as React.KeyboardEvent;
    const handle = (id: number) => result.current.handleProps(id) as { onKeyDown: (e: React.KeyboardEvent) => void };
    act(() => handle(2).onKeyDown(key('ArrowUp')));
    expect(onCommit).toHaveBeenLastCalledWith([2, 1, 3]);
    act(() => handle(3).onKeyDown(key('ArrowDown')));
    act(() => handle(3).onKeyDown(key('Enter')));
    expect(onCommit).toHaveBeenCalledTimes(1);
    act(() => result.current.moveDown(1));
    expect(onCommit).toHaveBeenLastCalledWith([2, 1, 3]);
    act(() => result.current.moveUp(3));
    expect(onCommit).toHaveBeenLastCalledWith([1, 3, 2]);
  });

  it('FE-COMP-PLACEORDER-005: switched off, the rows and handles carry no drag at all', () => {
    const { result } = renderHook(() => usePlaceReorder([1, 2], false, vi.fn()));
    expect(result.current.handleProps(1)).toEqual({});
    expect(result.current.rowProps(1)).toEqual({});
  });
});
