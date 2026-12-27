import { fireEvent } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '../../../tests/helpers/render';
import { NO_LEG_COLORS, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import type { RouteSegment } from '../../types';
import { routeLegKey } from '../Map/dayMapLines';
import { HotelRouteConnector, RouteConnector } from './DayPlanSidebarRouteConnector';

const seg = {
  from: [1, 2],
  to: [3, 4],
  drivingText: '43 min',
  walkingText: '7 h',
  distanceText: '37.5 km',
} as RouteSegment;
const key = routeLegKey(seg);
beforeEach(() => useRouteLegFocusStore.setState({ hovered: null, pinned: null, colors: NO_LEG_COLORS }));

it('FE-PLANNER-LEGCONN-001: pointing at a leg in the plan looks at it on the map, until the pointer leaves', () => {
  const { container } = render(<RouteConnector seg={seg} profile="driving" dayId={1} />);
  fireEvent.mouseEnter(screen.getByText('43 min'));
  expect(useRouteLegFocusStore.getState().hovered).toBe(key);
  fireEvent.mouseLeave(container.firstElementChild as HTMLElement);
  expect(useRouteLegFocusStore.getState().hovered).toBeNull();
});

it('FE-PLANNER-LEGCONN-002: the leg looked at on the map stands out in the plan, a hotel’s leg too', () => {
  const { container } = render(
    <>
      <HotelRouteConnector seg={seg} profile="driving" dayId={1} name="Casa" placement="top" />
      <RouteConnector seg={{ ...seg, to: [9, 9] }} profile="driving" dayId={1} />
    </>
  );
  expect(container.querySelectorAll('[data-focused]')).toHaveLength(0);
  act(() => useRouteLegFocusStore.getState().pin(key));
  expect(container.querySelectorAll('[data-focused]')).toHaveLength(1);
});

it('FE-PLANNER-LEGCONN-003: a leg kept on the map brings its row into view', () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  render(<RouteConnector seg={seg} profile="driving" dayId={1} />);
  act(() => useRouteLegFocusStore.getState().setHovered(key));
  expect(scrollIntoView).not.toHaveBeenCalled();
  act(() => useRouteLegFocusStore.getState().pin(key));
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it('FE-PLANNER-LEGCONN-004: the pill wears the colour its line has on the map, and only for the day on it', () => {
  render(<RouteConnector seg={seg} profile="driving" dayId={1} />);
  expect(screen.queryByTestId('leg-color')).toBeNull();
  act(() => useRouteLegFocusStore.getState().setColors({ dayId: 1, byLeg: { [key]: '#f97316' } }));
  expect(screen.getByTestId('leg-color')).toHaveStyle({ backgroundColor: '#f97316' });
  act(() => useRouteLegFocusStore.getState().setColors({ dayId: 2, byLeg: { [key]: '#f97316' } }));
  expect(screen.queryByTestId('leg-color')).toBeNull();
});
