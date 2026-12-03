// FE-MOB-JSET-001 to FE-MOB-JSET-037
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '../../../helpers/render';
import MJourneySettingsSheet from '../../../../src/mobile/screens/journey/MJourneySettingsSheet';
import { journeyApi } from '../../../../src/api/client';
import { useJourneyStore } from '../../../../src/store/journeyStore';
import type { JourneyDetail } from '../../../../src/store/journeyStore';
import type { JourneyRecordingPrepState } from '../../../../src/components/Journey/useJourneyRecordingPrep';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

type AddToast = NonNullable<typeof window.__addToast>;
let addToast: Mock<AddToast>;

const journeyStoreInitial = useJourneyStore.getState();

function buildJourney(over: Partial<JourneyDetail> = {}): JourneyDetail {
  return {
    id: 12,
    user_id: 1,
    title: 'Japan 2026',
    subtitle: 'Tokyo & Kyoto',
    cover_gradient: null,
    cover_image: null,
    status: 'active',
    created_at: 0,
    updated_at: 0,
    entries: [],
    gallery: [],
    trips: [
      { trip_id: 3, added_at: 0, title: 'Tokyo trip', start_date: '2026-05-01', end_date: '2026-05-09', cover_image: null, currency: 'EUR', place_count: 8 },
    ],
    contributors: [
      { journey_id: 12, user_id: 1, role: 'owner', added_at: 0, username: 'maurice', avatar: null },
      { journey_id: 12, user_id: 2, role: 'editor', added_at: 0, username: 'julien', avatar: null },
    ],
    stats: { entries: 2, photos: 5, places: 8 },
    ...over,
  };
}

function setup(over: Partial<JourneyDetail> = {}, recordingPrep?: JourneyRecordingPrepState) {
  const props = {
    journey: buildJourney(over),
    onClose: vi.fn(),
    onSaved: vi.fn(),
    onOpenInvite: vi.fn(),
    onRefresh: vi.fn(),
    recordingPrep,
  };
  const view = render(<MJourneySettingsSheet {...props} />);
  return { ...view, props };
}

function openArea(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

let updateJourney: Mock<(id: number, data: Record<string, unknown>) => Promise<void>>;
let deleteJourney: Mock<(id: number) => Promise<void>>;

/** The sheet and the confirm dialog both portal into body — scope by dialog title. */
async function confirmButton(dialogTitle: string, label: string): Promise<HTMLElement> {
  const modal = await screen.findByRole('dialog', { name: dialogTitle });
  return within(modal).getByRole('button', { name: label });
}

beforeEach(() => {
  vi.clearAllMocks();
  addToast = vi.fn<AddToast>(() => 0);
  window.__addToast = addToast;
  updateJourney = vi.fn(async () => {});
  deleteJourney = vi.fn(async () => {});
  useJourneyStore.setState({ ...journeyStoreInitial, updateJourney, deleteJourney }, true);
  vi.spyOn(journeyApi, 'getShareLink').mockResolvedValue({ link: null });
});

afterEach(() => {
  delete window.__addToast;
  vi.restoreAllMocks();
  useJourneyStore.setState(journeyStoreInitial, true);
});

describe('MJourneySettingsSheet', () => {
  it('FE-MOB-JSET-001: renders the journey name, subtitle and synced trips', async () => {
    setup();
    openArea('Edit');
    expect(await screen.findByDisplayValue('Japan 2026')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Tokyo & Kyoto')).toBeInTheDocument();
    openArea('Back');
    openArea(/^Synced Trips/);
    expect(screen.getByText('Tokyo trip')).toBeInTheDocument();
    expect(screen.getByText('8 places')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-2683: lists the people a linked trip lets in, and nothing without', async () => {
    const { unmount } = setup();
    openArea(/^Contributors/);
    expect(screen.queryByText('Through trips')).not.toBeInTheDocument();
    unmount();

    setup({ trip_access: [{ user_id: 7, role: 'editor', username: 'lena', avatar: null, trip_id: 3, trip_title: 'Tokyo trip' }] });
    openArea(/^Contributors/);
    expect(await screen.findByText('Through trips')).toBeInTheDocument();
    expect(screen.getByText('lena')).toBeInTheDocument();
    expect(screen.getByText('via Tokyo trip')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-002: shows the empty hint when no trip is linked', async () => {
    setup({ trips: [] });
    openArea(/^Synced Trips/);
    expect(await screen.findByText('No trips linked')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-003: saving posts the edited title and subtitle and reports back', async () => {
    const { props } = setup();
    openArea('Edit');
    fireEvent.change(await screen.findByDisplayValue('Japan 2026'), { target: { value: 'Japan 2027' } });
    fireEvent.change(screen.getByDisplayValue('Tokyo & Kyoto'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { title: 'Japan 2027', subtitle: null }));
    expect(props.onSaved).toHaveBeenCalledTimes(1);
  });

  it('FE-MOB-JSET-004: a failing save shows an error toast and keeps the sheet open', async () => {
    updateJourney.mockRejectedValueOnce(new Error('nope'));
    const { props } = setup();
    openArea('Edit');
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to save', 'error', undefined));
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-005: the save button is disabled while the title is empty', async () => {
    setup();
    openArea('Edit');
    fireEvent.change(await screen.findByDisplayValue('Japan 2026'), { target: { value: '  ' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('FE-MOB-JSET-006: uploading a cover sends the file and refreshes', async () => {
    const upload = vi.spyOn(journeyApi, 'uploadCover').mockResolvedValue({});
    const { props, container } = setup();
    openArea('Edit');
    const input = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'cover.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(upload.mock.calls[0][0]).toBe(12);
    expect((upload.mock.calls[0][1] as FormData).get('cover')).toBe(file);
    await waitFor(() => expect(props.onRefresh).toHaveBeenCalled());
    expect(addToast).toHaveBeenCalledWith('Cover updated', 'success', undefined);
  });

  it('FE-MOB-JSET-007: a failing cover upload shows an error toast', async () => {
    vi.spyOn(journeyApi, 'uploadCover').mockRejectedValue(new Error('too big'));
    const { props, container } = setup();
    openArea('Edit');
    const input = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'cover.jpg', { type: 'image/jpeg' })] } });

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Upload failed', 'error', undefined));
    expect(props.onRefresh).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-008: choosing no file leaves the upload untouched', async () => {
    const upload = vi.spyOn(journeyApi, 'uploadCover').mockResolvedValue({});
    const { container } = setup();
    openArea('Edit');
    const input = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(upload).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-009: Add trip loads the available trips and hides already linked ones', async () => {
    vi.spyOn(journeyApi, 'availableTrips').mockResolvedValue({
      trips: [{ id: 3, title: 'Tokyo trip' }, { id: 4, title: 'Oslo trip' }],
    });
    setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Trip' }));

    expect(await screen.findByText('Oslo trip')).toBeInTheDocument();
    expect(screen.queryByText('Tokyo trip')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Tokyo trip')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-010: linking a trip calls the API and refreshes', async () => {
    vi.spyOn(journeyApi, 'availableTrips').mockResolvedValue({ trips: [{ id: 4, title: 'Oslo trip' }] });
    const addTrip = vi.spyOn(journeyApi, 'addTrip').mockResolvedValue({});
    const { props } = setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Trip' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Link' }));

    await waitFor(() => expect(addTrip).toHaveBeenCalledWith(12, 4));
    expect(addToast).toHaveBeenCalledWith('Trip linked', 'success', undefined);
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it('FE-MOB-JSET-011: a failing link shows an error toast', async () => {
    vi.spyOn(journeyApi, 'availableTrips').mockResolvedValue({ trips: [{ id: 4, title: 'Oslo trip' }] });
    vi.spyOn(journeyApi, 'addTrip').mockRejectedValue(new Error('boom'));
    setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Trip' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Link' }));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to link trip', 'error', undefined));
  });

  it('FE-MOB-JSET-012: an empty available-trips response shows the placeholder', async () => {
    vi.spyOn(journeyApi, 'availableTrips').mockRejectedValue(new Error('offline'));
    setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Trip' }));
    expect(await screen.findByText('No trips available')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-013: unlinking a trip asks for confirmation and then removes it', async () => {
    const removeTrip = vi.spyOn(journeyApi, 'removeTrip').mockResolvedValue({});
    const { props } = setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink Trip' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink' }));

    await waitFor(() => expect(removeTrip).toHaveBeenCalledWith(12, 3));
    expect(addToast).toHaveBeenCalledWith('Trip unlinked', 'success', undefined);
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it('FE-MOB-JSET-014: a failing unlink shows an error toast', async () => {
    vi.spyOn(journeyApi, 'removeTrip').mockRejectedValue(new Error('boom'));
    setup();
    openArea(/^Synced Trips/);
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink Trip' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink' }));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to unlink trip', 'error', undefined));
  });

  it('FE-MOB-JSET-015: contributors are listed and only non-owners can be removed', async () => {
    const remove = vi.spyOn(journeyApi, 'removeContributor').mockResolvedValue({});
    const { props } = setup();
    openArea(/^Contributors/);

    expect(await screen.findByText('maurice')).toBeInTheDocument();
    expect(screen.getByText('julien')).toBeInTheDocument();
    const removeButtons = screen.getAllByRole('button', { name: 'Remove contributor' });
    expect(removeButtons).toHaveLength(1);

    fireEvent.click(removeButtons[0]);
    fireEvent.click(await confirmButton('Remove contributor', 'Remove'));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(12, 2));
    expect(addToast).toHaveBeenCalledWith('Contributor removed', 'success', undefined);
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it('FE-MOB-JSET-016: declining the confirm keeps the contributor', async () => {
    const remove = vi.spyOn(journeyApi, 'removeContributor').mockResolvedValue({});
    setup();
    openArea(/^Contributors/);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove contributor' }));
    fireEvent.click(await confirmButton('Remove contributor', 'Cancel'));
    expect(remove).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-017: a failing contributor removal shows an error toast', async () => {
    vi.spyOn(journeyApi, 'removeContributor').mockRejectedValue(new Error('nope'));
    setup();
    openArea(/^Contributors/);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove contributor' }));
    fireEvent.click(await confirmButton('Remove contributor', 'Remove'));
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to remove contributor', 'error', undefined));
  });

  it('FE-MOB-JSET-018: creating a share link reveals the public URL and its toggles', async () => {
    vi.spyOn(journeyApi, 'createShareLink').mockResolvedValue({ token: 'tok-1' });
    setup();
    openArea('Public Share');
    fireEvent.click(await screen.findByRole('button', { name: 'Create share link' }));

    expect(await screen.findByDisplayValue(`${window.location.origin}/public/journey/tok-1`)).toBeInTheDocument();
    expect(addToast).toHaveBeenCalledWith('Share link created', 'success', undefined);
    for (const section of ['Timeline', 'Gallery', 'Map']) {
      expect(screen.getByRole('switch', { name: section })).toBeInTheDocument();
    }
  });

  it('FE-MOB-JSET-019: a failing share-link creation shows an error toast', async () => {
    vi.spyOn(journeyApi, 'createShareLink').mockRejectedValue(new Error('boom'));
    setup();
    openArea('Public Share');
    fireEvent.click(await screen.findByRole('button', { name: 'Create share link' }));
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to create link', 'error', undefined));
  });

  it('FE-MOB-JSET-020: an existing link is loaded, copied and its permissions toggled', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: false },
    });
    const create = vi.spyOn(journeyApi, 'createShareLink').mockResolvedValue({ token: 'tok-9' });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, writable: true, value: { writeText } });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, writable: true, value: true });
    setup();
    openArea('Public Share');

    expect(await screen.findByDisplayValue(`${window.location.origin}/public/journey/tok-9`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/public/journey/tok-9`);
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Map' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(12, { share_timeline: true, share_gallery: true, share_map: true }),
    );
    expect(screen.getByRole('switch', { name: 'Map' })).toHaveAttribute('aria-checked', 'true');
  });

  it('FE-MOB-JSET-021: a failing permission toggle rolls the switch back', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: true },
    });
    vi.spyOn(journeyApi, 'createShareLink').mockRejectedValue(new Error('boom'));
    setup();
    openArea('Public Share');

    fireEvent.click(await screen.findByRole('switch', { name: 'Gallery' }));
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to update', 'error', undefined));
    expect(screen.getByRole('switch', { name: 'Gallery' })).toHaveAttribute('aria-checked', 'true');
  });

  it('FE-MOB-JSET-022: removing the share link hides the URL again', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: true },
    });
    const del = vi.spyOn(journeyApi, 'deleteShareLink').mockResolvedValue({});
    setup();
    openArea('Public Share');

    fireEvent.click(await screen.findByRole('button', { name: 'Remove share link' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith(12));
    expect(await screen.findByRole('button', { name: 'Create share link' })).toBeInTheDocument();
    expect(addToast).toHaveBeenCalledWith('Share link deleted', 'success', undefined);
  });

  it('FE-MOB-JSET-023: a failing share-link removal shows an error toast', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: true },
    });
    vi.spyOn(journeyApi, 'deleteShareLink').mockRejectedValue(new Error('boom'));
    setup();
    openArea('Public Share');
    fireEvent.click(await screen.findByRole('button', { name: 'Remove share link' }));
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to delete', 'error', undefined));
  });

  it('FE-MOB-JSET-024: archiving an active journey flips its status', async () => {
    const { props } = setup();
    openArea('Status');
    fireEvent.click(await screen.findByRole('button', { name: 'Archive Journey' }));

    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { status: 'archived' }));
    expect(addToast).toHaveBeenCalledWith('Journey archived', 'success', undefined);
    expect(props.onSaved).toHaveBeenCalled();
  });

  it('FE-MOB-JSET-025: an archived journey offers to restore it', async () => {
    setup({ status: 'archived' });
    openArea('Status');
    fireEvent.click(await screen.findByRole('button', { name: 'Restore Journey' }));

    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { status: 'active' }));
    expect(addToast).toHaveBeenCalledWith('Journey reopened', 'success', undefined);
  });

  it('FE-MOB-JSET-026: a failing archive shows an error toast', async () => {
    updateJourney.mockRejectedValueOnce(new Error('nope'));
    setup();
    openArea('Status');
    fireEvent.click(await screen.findByRole('button', { name: 'Archive Journey' }));
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to save', 'error', undefined));
  });

  it('FE-MOB-JSET-027: deleting the journey confirms and returns to the list', async () => {
    setup();
    openArea('Status');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    fireEvent.click(await confirmButton('Delete Journey', 'Delete'));

    await waitFor(() => expect(deleteJourney).toHaveBeenCalledWith(12));
    expect(mockNavigate).toHaveBeenCalledWith('/journey');
  });

  it('FE-MOB-JSET-028: a failing delete keeps the user on the sheet', async () => {
    deleteJourney.mockRejectedValueOnce(new Error('nope'));
    setup();
    openArea('Status');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    fireEvent.click(await confirmButton('Delete Journey', 'Delete'));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to delete', 'error', undefined));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-029: the cancel and invite buttons call back out', async () => {
    const { props } = setup();
    openArea(/^Contributors/);
    fireEvent.click(await screen.findByRole('button', { name: 'Invite Contributor' }));
    expect(props.onOpenInvite).toHaveBeenCalledTimes(1);

    openArea('Close');
    expect(props.onClose).toHaveBeenCalled();
  });

  // A self-hosted install served over plain HTTP has no navigator.clipboard, and the
  // unguarded call used to throw before the button ever showed feedback.
  it('FE-MOB-JSET-031: copies through execCommand when the clipboard API is unavailable', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: false },
    });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, writable: true, value: undefined });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, writable: true, value: false });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, writable: true, value: execCommand });
    setup();
    openArea('Public Share');

    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'));
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();
    // The temporary textarea is removed again.
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('FE-MOB-JSET-030: an existing cover is shown instead of the gradient', async () => {
    setup({ cover_image: 'covers/j.jpg' });
    openArea('Edit');
    await waitFor(() =>
      expect(document.querySelector('img[src="/uploads/covers/j.jpg"]')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Change cover' })).toBeInTheDocument();
  });

  // #2194: the phone is the only surface a mobile-only owner ever sees, so the
  // switch has to live here too, with the semantics of the desktop dialog.
  it('FE-MOB-JSET-032: the trip-GPX switch reads off by default and turns on in one tap', async () => {
    const { props } = setup();
    openArea('Map');

    const tracks = await screen.findByRole('switch', { name: /GPX/i });
    expect(tracks).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(tracks);

    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { show_trip_tracks: true }));
    // Refresh, never onSaved: onSaved closes the sheet as the switch is flipped.
    await waitFor(() => expect(props.onRefresh).toHaveBeenCalled());
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-033: a journey that already draws its tracks switches them back off', async () => {
    // The column is INTEGER, so what arrives over the wire is 1, not true.
    setup({ show_trip_tracks: 1 });
    openArea('Map');

    const tracks = await screen.findByRole('switch', { name: /GPX/i });
    expect(tracks).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(tracks);
    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { show_trip_tracks: false }));
  });

  it('FE-MOB-JSET-034: a failing switch write says so and leaves the sheet open', async () => {
    updateJourney.mockRejectedValueOnce(new Error('nope'));
    const { props } = setup();
    openArea('Map');

    fireEvent.click(await screen.findByRole('switch', { name: /GPX/i }));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Failed to save', 'error', undefined));
    expect(props.onRefresh).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('FE-MOB-JSET-035: the owner switches the preparation of recorded days and fetches by hand under its status (JRN-03)', async () => {
    const recordingPrep: JourneyRecordingPrepState = {
      prep: { enabled: true, connection: 'ready', lastAttemptAt: null, lastSuccessAt: null, lastError: null },
      saving: false,
      fetching: false,
      statusLine: { text: 'Not fetched yet. The next background sync starts it.', tone: 'muted' },
      canFetch: true,
      setEnabled: vi.fn(async () => {}),
      fetchNow: vi.fn(async () => {}),
      dayPrep: () => null,
    };
    setup({ auto_prepare_recordings: 1 }, recordingPrep);
    openArea('Map');

    const prepSwitch = await screen.findByRole('switch', { name: 'Prepare recorded days automatically' });
    expect(prepSwitch).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Not fetched yet. The next background sync starts it.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Fetch now' }));
    expect(recordingPrep.fetchNow).toHaveBeenCalledTimes(1);
    fireEvent.click(prepSwitch);
    expect(recordingPrep.setEnabled).toHaveBeenCalledWith(false);
  });

  it('FE-MOB-JSET-036: without the Dawarich addon the sheet offers no such switch', async () => {
    setup();
    openArea('Map');
    await screen.findByRole('switch', { name: /GPX/i });
    expect(screen.queryByRole('switch', { name: 'Prepare recorded days automatically' })).not.toBeInTheDocument();
  });

  it('opens the mobile photo location setting and saves it without leaving the dialog', async () => {
    const { props } = setup();
    openArea('Entry fields');
    fireEvent.click(screen.getByRole('switch', { name: 'Place entries from their photos' }));
    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { photo_location: true }));
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it('does not offer to create a public link while checking access or after a forbidden response', async () => {
    vi.mocked(journeyApi.getShareLink).mockRejectedValue({ response: { status: 403 } });
    setup();
    openArea('Public Share');
    expect(screen.queryByRole('button', { name: 'Create share link' })).not.toBeInTheDocument();
    expect(await screen.findByText('Public sharing disabled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create share link' })).not.toBeInTheDocument();
  });

  it('sets the public link password from the mobile form and returns to the share settings', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: true },
    });
    const protect = vi.spyOn(journeyApi, 'createShareLink').mockResolvedValue({ token: 'tok-9' });
    setup();
    openArea('Public Share');
    fireEvent.click(await screen.findByRole('button', { name: 'Set password' }));
    const dialog = screen.getByRole('dialog', { name: 'Link password' });
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Password'), { target: { value: 'sample-password' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(protect).toHaveBeenCalledWith(12, { password: 'sample-password' }));
    expect(await screen.findByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('lets the owner override the journey status on mobile', async () => {
    setup();
    openArea('Status');
    expect(screen.getByRole('button', { name: 'Automatic' })).toHaveAttribute('aria-pressed', 'true');
    openArea('Draft');
    await waitFor(() => expect(updateJourney).toHaveBeenCalledWith(12, { status_override: 'draft' }));
  });

  it('keeps the name draft when going back and discards it when cancelling the edit', () => {
    setup();
    openArea('Edit');
    fireEvent.change(screen.getByDisplayValue('Japan 2026'), { target: { value: 'Japan 2027' } });
    openArea('Back');
    openArea('Edit');
    expect(screen.getByDisplayValue('Japan 2027')).toBeInTheDocument();
    openArea('Cancel');
    openArea('Edit');
    expect(screen.getByDisplayValue('Japan 2026')).toBeInTheDocument();
  });

  it('FE-MOB-JSET-037: the trip plan and the recorded routes switch under a shared map and wait for it otherwise (JRN-04)', async () => {
    vi.mocked(journeyApi.getShareLink).mockResolvedValue({
      link: { token: 'tok-9', share_timeline: true, share_gallery: true, share_map: true },
    });
    const create = vi.spyOn(journeyApi, 'createShareLink').mockResolvedValue({ token: 'tok-9' });
    setup();
    openArea('Public Share');

    const plan = await screen.findByRole('switch', { name: 'Trip plan' });
    expect(plan).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(plan);
    await waitFor(() => expect(create).toHaveBeenCalledWith(12, expect.objectContaining({ share_plan: true })));
    expect(screen.getByRole('switch', { name: 'Trip plan' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('switch', { name: 'Map' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Recorded routes' })).toBeDisabled());
    expect(screen.getAllByText('Share the map to switch this on')).toHaveLength(2);
  });
});
