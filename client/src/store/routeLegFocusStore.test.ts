import { beforeEach, expect, it } from 'vitest';
import { focusedLegOf, useRouteLegFocusStore } from './routeLegFocusStore';

const state = () => useRouteLegFocusStore.getState();
beforeEach(() => useRouteLegFocusStore.setState({ hovered: null, pinned: null }));

it('FE-STORE-LEGFOCUS-001: a click keeps a leg, the pointer looks past it, a second click lets go', () => {
  state().pin('a');
  expect(focusedLegOf(state())).toBe('a');
  state().setHovered('b');
  expect(focusedLegOf(state())).toBe('b');
  state().setHovered(null);
  state().pin('a');
  expect(focusedLegOf(state())).toBeNull();
});

it('FE-STORE-LEGFOCUS-002: letting go of any leg is safe when none is kept', () => {
  state().pin(null);
  expect(state().pinned).toBeNull();
});
