// FE-PLANNER-PLFILEREM-001 to FE-PLANNER-PLFILEREM-009: removing a file from a place (#3480)
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildTrip, buildTripFile, buildUser } from '../../../tests/helpers/factories';
import { server } from '../../../tests/helpers/msw/server';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { TranslationProvider } from '../../i18n/TranslationContext';
import { useAuthStore } from '../../store/authStore';
import { usePermissionsStore } from '../../store/permissionsStore';
import { useTripStore } from '../../store/tripStore';
import type { TripFile } from '../../types';
import { PendingFiles } from './PlaceFormMedia';
import { useAttachedPlaceFiles, usePlaceFileRemoval } from './usePlaceFileRemoval';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../shared/Toast', async (original) => ({
  ...(await original<typeof import('../shared/Toast')>()),
  useToast: () => toast,
}));

const wrapper = ({ children }: { children: ReactNode }) => <TranslationProvider>{children}</TranslationProvider>;
const own = buildTripFile({ id: 7, trip_id: 1, place_id: 4, original_name: 'map.pdf' });
const shared = buildTripFile({ id: 8, trip_id: 1, place_id: 4, linked_place_ids: [4], linked_reservation_ids: [9] });
const pinned = buildTripFile({ id: 9, trip_id: 1, linked_assignment_ids: [11], linked_reservation_ids: [9] });
const ofBooking = buildTripFile({ id: 10, trip_id: 1, reservation_id: 9 });

let calls: string[];

function removalOf(file: TripFile, placeId: number | null = 4) {
  const { result } = renderHook(() => usePlaceFileRemoval(placeId, [11]), { wrapper });
  return result.current(file);
}

beforeEach(() => {
  resetAllStores();
  calls = [];
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true });
  seedStore(useTripStore, { trip: buildTrip({ id: 1, user_id: 1 }), files: [own, shared, pinned, ofBooking] });
  vi.clearAllMocks();
  server.use(
    http.delete('/api/trips/1/files/:id', ({ params }) => {
      calls.push(`trash ${params.id}`);
      return HttpResponse.json({ success: true });
    }),
    http.put('/api/trips/1/files/:id', async ({ params, request }) => {
      calls.push(`put ${params.id} ${JSON.stringify(await request.json())}`);
      return HttpResponse.json({ file: { ...shared, place_id: null } });
    }),
    http.get('/api/trips/1/files/:id/links', () =>
      HttpResponse.json({
        links: [
          { id: 20, reservation_id: 9 },
          { id: 21, place_id: 4 },
          { id: 22, assignment_id: 11 },
        ],
      })
    ),
    http.delete('/api/trips/1/files/:id/link/:linkId', ({ params, request }) => {
      calls.push(`unlink ${params.id} ${params.linkId} ${new URL(request.url).searchParams.get('target')}`);
      return HttpResponse.json({ success: true });
    }),
    http.get('/api/trips/1/files', () => HttpResponse.json({ files: [own] }))
  );
});

describe('usePlaceFileRemoval', () => {
  it('FE-PLANNER-PLFILEREM-001: a file only this place has moves to the trash, once however often it is clicked', async () => {
    const removal = removalOf(own);
    expect(removal).toMatchObject({ kind: 'trash', label: 'Delete' });
    await act(async () => {
      await Promise.all([removal?.run(), removal?.run()]);
    });
    expect(calls).toEqual(['trash 7']);
    expect(useTripStore.getState().files.map((f) => f.id)).toEqual([8, 9, 10]);
    expect(toast.success).toHaveBeenCalledWith('Moved to trash');
  });

  it('FE-PLANNER-PLFILEREM-002: a file a booking holds too only comes off the place, column and link row', async () => {
    const removal = removalOf(shared);
    expect(removal).toMatchObject({ kind: 'unlink', label: 'Remove link' });
    await act(() => removal?.run());
    expect(calls).toEqual(['put 8 {"place_id":null}', 'unlink 8 21 place_id']);
    expect(useTripStore.getState().files.map((f) => f.id)).toEqual([7]);
  });

  it('FE-PLANNER-PLFILEREM-003: a file pinned to the stop comes off the stop', async () => {
    const removal = removalOf(pinned);
    await act(() => removal?.run());
    expect(calls).toEqual(['unlink 9 22 assignment_id']);
  });

  it('FE-PLANNER-PLFILEREM-004: the file of a booking on the place offers nothing here, nor does a card without a place', () => {
    expect(removalOf(ofBooking)).toBeNull();
    expect(removalOf(own, null)).toBeNull();
  });

  it('FE-PLANNER-PLFILEREM-005: without the right to delete or to edit files there is no button', () => {
    seedStore(useAuthStore, { user: buildUser({ id: 2 }), isAuthenticated: true });
    seedStore(usePermissionsStore, { permissions: { file_delete: 'trip_owner', file_edit: 'trip_owner' } });
    expect(removalOf(own)).toBeNull();
    expect(removalOf(shared)).toBeNull();
  });

  it('FE-PLANNER-PLFILEREM-006: a refused unlink says so', async () => {
    server.use(http.put('/api/trips/1/files/8', () => HttpResponse.json({ error: 'Not allowed' }, { status: 403 })));
    const removal = removalOf(shared);
    await act(() => removal?.run());
    expect(toast.error).toHaveBeenCalledWith('Failed to save');
  });

  it('FE-PLANNER-PLFILEREM-008: a file a booking holds stays one after another member starred it', () => {
    const { linked_place_ids: _places, linked_reservation_ids: _bookings, ...starred } = { ...shared, starred: 1 };
    act(() => useTripStore.getState().handleRemoteEvent({ type: 'file:updated', file: starred }));
    const file = useTripStore.getState().files.find((f) => f.id === 8);
    expect(file?.starred).toBe(1);
    expect(file && removalOf(file)).toMatchObject({ kind: 'unlink' });
  });

  it('FE-PLANNER-PLFILEREM-009: an expense receipt only comes off the place while the budget is not loaded', () => {
    seedStore(useTripStore, { budgetItems: [] });
    expect(removalOf({ ...own, linked_budget_item_ids: [3] })).toMatchObject({ kind: 'unlink' });
  });
});

describe('useAttachedPlaceFiles', () => {
  it('FE-PLANNER-PLFILEREM-007: the editor lists the files the place has, without those of its bookings, and removes one', async () => {
    function Editor() {
      const { attached, removalOf: of } = useAttachedPlaceFiles(4, null);
      return (
        <PendingFiles
          files={[]}
          attached={attached}
          removalOf={of}
          canAttach={false}
          fileRef={{ current: null }}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          t={((key: string) => key) as never}
        />
      );
    }
    render(<Editor />);
    expect(screen.getByTestId('attached-files')).toHaveTextContent('map.pdf');
    expect(screen.queryByText('files.attach')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete: map.pdf' }));
    await vi.waitFor(() => expect(calls).toEqual(['trash 7']));
    await vi.waitFor(() => expect(screen.queryByText('map.pdf')).not.toBeInTheDocument());
    expect(renderHook(() => useAttachedPlaceFiles(null, null), { wrapper }).result.current.attached).toEqual([]);
  });
});
