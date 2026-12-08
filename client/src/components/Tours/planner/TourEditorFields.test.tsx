import { describe, expect, it } from 'vitest';
import { render, screen } from '../../../../tests/helpers/render';
import { hikePlannerDefaults } from '../../../../tests/helpers/tourPlannerStub';
import { TourNameField } from './TourEditorFields';
import type { TourPlannerController } from './useTourPlanner';

const planner = { ...hikePlannerDefaults(), name: 'Ridge loop' } as unknown as TourPlannerController;

describe('TourNameField', () => {
  it('in the header keeps the dimmed disabled look and adds the medium weight', () => {
    render(<TourNameField planner={planner} locked inHeader />);
    const input = screen.getByRole('textbox');
    expect(input).toBeDisabled();
    expect(input.className.split(' ')).toEqual(expect.arrayContaining(['disabled:opacity-50', 'font-medium']));
  });
});
