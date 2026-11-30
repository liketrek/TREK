import { fireEvent, render, screen } from '@testing-library/react';
import type { JourneyEntriesFromPhotosCluster } from '@trek/shared';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import JourneyFromPhotosList from './JourneyFromPhotosList';

vi.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'en' }) }));

type State = ComponentProps<typeof JourneyFromPhotosList>['state'];

const cluster: JourneyEntriesFromPhotosCluster = {
  date: '2026-05-14',
  startTime: '09:00',
  endTime: '10:00',
  timezone: 'Europe/Rome',
  lat: null,
  lng: null,
  countryCode: null,
  locationName: null,
  suggestedTitle: 'Canal walk',
  titleSource: 'date',
  photoIds: [4, 5],
  photoCount: 2,
  coverPhotoId: 4,
};

function draftState(patch: Partial<State> = {}): State {
  return {
    clusters: [],
    withoutCaptureTime: 0,
    maxGapMinutes: 180,
    setMaxGapMinutes: vi.fn(),
    loading: false,
    error: null,
    retry: vi.fn(),
    isSelected: () => true,
    titleOf: (item) => item.suggestedTitle,
    selectedCount: 1,
    toggle: vi.fn(),
    selectAll: vi.fn(),
    rename: vi.fn(),
    busy: false,
    canSubmit: true,
    submit: vi.fn(),
    ...patch,
  };
}

describe('choosing gallery photo drafts', () => {
  it('shows waiting, retry and empty states in the same panel', () => {
    const coverOf = () => null;
    const retry = vi.fn();
    const { container, rerender } = render(
      <JourneyFromPhotosList coverOf={coverOf} state={draftState({ loading: true })} />
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    rerender(<JourneyFromPhotosList coverOf={coverOf} state={draftState({ error: 'Unavailable', retry })} />);
    expect(screen.getByText('Unavailable')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'common.errorRetry' }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<JourneyFromPhotosList coverOf={coverOf} state={draftState({ withoutCaptureTime: 4 })} />);
    expect(screen.getByText('journey.fromPhotos.empty')).toBeVisible();
    expect(screen.getByText('journey.fromPhotos.withoutTime')).toBeVisible();
  });

  it('renders a group, can change its selection and title, and explains missing capture data', () => {
    const coverOf = vi.fn(() => '/gallery/4');
    const toggle = vi.fn();
    const rename = vi.fn();
    const state = draftState({ clusters: [cluster], withoutCaptureTime: 1, toggle, rename });
    const { rerender } = render(<JourneyFromPhotosList coverOf={coverOf} state={state} />);
    expect(coverOf).toHaveBeenCalledWith(4);
    expect(screen.getByText('journey.fromPhotos.noPlace')).toBeVisible();
    expect(screen.getByText('journey.fromPhotos.withoutTime')).toBeVisible();
    const selection = screen.getByRole('checkbox', { name: 'Canal walk' });
    expect(selection).toBeChecked();
    fireEvent.click(selection);
    expect(toggle).toHaveBeenCalledWith(cluster);
    const title = screen.getByRole('textbox', { name: 'common.title' });
    fireEvent.change(title, { target: { value: 'Venice' } });
    expect(rename).toHaveBeenCalledWith(cluster, 'Venice');

    rerender(<JourneyFromPhotosList coverOf={() => null} state={{ ...state, isSelected: () => false }} />);
    expect(title).toBeDisabled();
    expect(selection).not.toBeChecked();
  });
});
