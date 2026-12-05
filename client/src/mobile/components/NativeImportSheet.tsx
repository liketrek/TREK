/**
 * NativeImportSheet: something was shared to TREK (native/sharedFiles.ts), so this
 * asks which trip it belongs to and opens that trip's booking import with the file
 * already chosen. Trips still ahead come first, the ones that ended after.
 *
 * A web page or a link is asked about first: kept among the trip's links
 * (Collaboration, Links), or read as a booking. A bare link, whose page the phone
 * could not read, can only be kept; with Collaboration off, a page can only be read.
 * Collaboration counts per trip: a link goes only to a trip that has it on.
 * A map link (Google Maps, Amap) can also become a place of the
 * trip (#2582): the trip's new place sheet opens and looks the link up.
 */
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Link2,
  Loader2,
  Luggage,
  MapPin,
  ScanText,
  Search,
  type LucideIcon,
} from 'lucide-react';
import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { isMapUrl } from '../../components/Planner/PlaceFormModal.helpers';
import { useToast } from '../../components/shared/Toast';
import { useTranslation } from '../../i18n';
import { saveSharedLink, useSharedImportStore, type SharedLink } from '../../native/sharedFiles';
import { tripRepo } from '../../repo/tripRepo';
import { useAddonStore } from '../../store/addonStore';
import { tripAddonsEntry, useTripAddonsStore } from '../../store/tripAddonsStore';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDate } from '../../utils/formatters';
import { sortTripsByRelevance } from '../../utils/heroTrip';
import { localIsoDate } from '../../utils/localDate';
import { offlineOr } from '../../utils/needsConnection';
import { textMatchesSearch } from '../../utils/placeSearch';
import { tripAddonEnabled } from '../../utils/tripAddons';
import { SHEET_SECONDARY } from '../screens/trip/sheets/MTripSheetUi';
import { AMOUNT_FIELD_CLS, FormSheetBody, FormSheetHeader } from '../screens/trip/sheets/PlSheetChrome';
import MIconBtn from './MIconBtn';
import MSheet from './MSheet';

interface TripRow {
  id: number;
  title: string;
  start_date?: string | null;
  end_date?: string | null;
}

type LinkChoice = 'link' | 'booking' | 'place';

/**
 * What to offer for a shared link: a place first when it points at a map, the links
 * when Collaboration is on, the import when there is a page to read.
 */
function linkChoicesOf(file: File, collabOn: boolean, url: string): LinkChoice[] {
  const choices: LinkChoice[] = [];
  if (isMapUrl(url)) choices.push('place');
  if (collabOn) choices.push('link');
  if (file.type !== 'text/uri-list') choices.push('booking');
  return choices;
}

interface StageInput {
  file: File | null;
  link: SharedLink | null;
  collabOn: boolean;
  picked: LinkChoice | null;
  /** The share sheet's trip could not take the link: the trips are offered after all. */
  presetFailed: boolean;
  /** Whether the trips and their Collaboration are read, so what a link may be for is known. */
  settled: boolean;
}

/** Where the sheet stands for the shared item: what it asks, and what a tap on a trip does. */
function stageOf({ file, link, collabOn, picked, presetFailed, settled }: StageInput) {
  const none: LinkChoice[] = [];
  if (!file || !link)
    return { choice: 'booking' as LinkChoice | null, asking: false, nowhere: false, choices: none, showTrips: true };
  if (!settled) return { choice: null, asking: false, nowhere: false, choices: none, showTrips: false };
  const choices = linkChoicesOf(file, collabOn, link.url);
  const choice = picked ?? (choices.length === 1 ? choices[0] : null);
  const asking = choice == null && choices.length > 1;
  const nowhere = choices.length === 0;
  // While the share sheet's trip takes the link there is nothing to choose.
  const presetTakes = link.presetTripId != null && choice === 'link' && !presetFailed;
  return { choice, asking, nowhere, choices, showTrips: !asking && !nowhere && !presetTakes };
}

function sheetTitle(t: (key: string) => string, asking: boolean, choice: LinkChoice | null): string {
  if (asking) return t('native.share.linkTitle');
  if (choice === 'place') return t('native.share.placeTrip');
  return choice === 'link' ? t('native.share.linkTrip') : t('native.share.title');
}

const NO_TRIPS: TripRow[] = [];
const LOADING_TRIPS = { trips: NO_TRIPS, status: 'loading' } as const;

type TripRows = { trips: TripRow[]; status: 'loading' | 'ready' | 'error' };

/** Read the same trips and relevance order as the dashboard. */
function useTripRows(open: boolean) {
  const [rows, setRows] = useState<TripRows>(LOADING_TRIPS);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    tripRepo.list().then(
      ({ trips }) => {
        if (live) setRows({ trips: sortTripsByRelevance(trips ?? [], localIsoDate()), status: 'ready' });
      },
      () => {
        if (live) setRows({ trips: NO_TRIPS, status: 'error' });
      }
    );
    return () => {
      live = false;
      setRows(LOADING_TRIPS);
    };
  }, [open, attempt]);
  return { ...rows, retry: () => setAttempt((value) => value + 1) };
}

const NOTHING_READ: ReadonlySet<number> = new Set();

/**
 * The trips a shared link may go to: those with Collaboration on, each by its
 * own list (the owner's choice, else the instance switch). Every trip's list is
 * read again once the sheet opens for a link, since a change made on a trip that
 * is not open here never reaches this device, so a trip that switched
 * Collaboration on is offered while the instance has it off, and one that
 * switched it off is not. `settled` once each of those reads answered or failed;
 * a later reload, a sync say, keeps the list held meanwhile and settles nothing again.
 */
function useCollabTrips(trips: TripRow[], active: boolean): { collabTrips: TripRow[]; settled: boolean } {
  const instanceOn = useAddonStore((s) => s.isEnabled('collab'));
  const load = useTripAddonsStore((s) => s.load);
  const [read, setRead] = useState(NOTHING_READ);
  useEffect(() => {
    if (!active) return;
    let live = true;
    trips.forEach((trip) => {
      void load(trip.id).then(() => {
        if (live) setRead((done) => new Set(done).add(trip.id));
      });
    });
    return () => {
      live = false;
      setRead(NOTHING_READ);
    };
  }, [active, trips, load]);
  const states = useTripAddonsStore(
    useShallow((state) =>
      trips.map((trip) => {
        if (!read.has(trip.id)) return 'waiting';
        return tripAddonEnabled(tripAddonsEntry(state, trip.id)?.addons, 'collab', instanceOn) ? 'on' : 'off';
      })
    )
  );
  return {
    collabTrips: trips.filter((_trip, i) => states[i] === 'on'),
    settled: states.every((state) => state !== 'waiting'),
  };
}

export default function NativeImportSheet(): React.ReactElement | null {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const file = useSharedImportStore((s) => s.file);
  const tripId = useSharedImportStore((s) => s.tripId);
  const link = useSharedImportStore((s) => s.link);
  const chooseTrip = useSharedImportStore((s) => s.chooseTrip);
  const choosePlaceTrip = useSharedImportStore((s) => s.choosePlaceTrip);
  const setFile = useSharedImportStore((s) => s.setFile);
  const instanceCollab = useAddonStore((s) => s.isEnabled('collab'));
  const open = !!file && tripId == null;
  const { trips, status: tripsStatus, retry } = useTripRows(open);
  const { collabTrips, settled } = useCollabTrips(trips, open && !!link);
  // Without a trip of its own to ask, the instance switch decides, as it always did.
  const collabOn = trips.length === 0 ? instanceCollab : collabTrips.length > 0;
  // Both belong to the item they were made for, so a newly shared one starts afresh.
  const [pick, setPick] = useState<{ file: File; choice: LinkChoice } | null>(null);
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const inFlight = useRef(new Set<File>());
  const [saving, setSaving] = useState<{ file: File; tripId: number } | null>(null);
  const savingTrip = saving?.file === file ? saving.tripId : null;
  const picked = pick && pick.file === file ? pick.choice : null;
  const { choice, asking, nowhere, choices, showTrips } = stageOf({
    file,
    link,
    collabOn,
    picked,
    presetFailed: failedFile != null && failedFile === file,
    settled: tripsStatus === 'ready' && settled,
  });

  // Once a trip is picked (here, or in the share sheet before the app opened), go to
  // it; its planner opens the booking import with the file (MTripShell).
  useEffect(() => {
    if (!file || tripId == null) return;
    const currentTrip = matchPath({ path: '/trips/:tripId', end: false }, pathname)?.params.tripId;
    if (currentTrip === String(tripId)) return;
    void navigate(`/trips/${tripId}`);
  }, [file, tripId, pathname, navigate]);

  const saveLink = async (id: number) => {
    if (!link || !file || inFlight.current.has(file)) return;
    inFlight.current.add(file);
    setSaving({ file, tripId: id });
    try {
      await saveSharedLink(id, link);
      if (useSharedImportStore.getState().file !== file) return;
      toast.success(t('native.share.linkSaved'));
      setFile(null);
      void navigate(`/trips/${id}?tab=collab`);
    } catch (err) {
      if (useSharedImportStore.getState().file !== file) return;
      toast.error(offlineOr(t, getApiErrorMessage(err, t('common.error'))));
      setFailedFile(file);
    } finally {
      inFlight.current.delete(file);
      setSaving((current) => (current?.file === file ? null : current));
    }
  };

  // The trip's new place sheet takes the map link from here (MTripShell, MPlaceEditSheet).
  const addPlace = (id: number) => {
    choosePlaceTrip(id);
    void navigate(`/trips/${id}`);
  };

  // The trip the share sheet picked, used as soon as it is clear what the link is for.
  const preset = link?.presetTripId ?? null;
  const applyPreset = useEffectEvent((id: number, use: LinkChoice) => {
    if (use === 'booking') chooseTrip(id);
    else if (use === 'place') addPlace(id);
    else if (failedFile !== file) void saveLink(id);
  });
  useEffect(() => {
    if (preset != null && choice != null && file) applyPreset(preset, choice);
  }, [preset, choice, file]);

  const pickTrip = (id: number) => {
    if (choice === 'link') void saveLink(id);
    else if (choice === 'place') addPlace(id);
    else chooseTrip(id);
  };

  const title = sheetTitle(t, asking, choice);
  const sourceName = link?.title ?? file?.name;
  const close = () => setFile(null);
  const back = picked && choices.length > 1 && savingTrip == null ? () => setPick(null) : undefined;
  const renderImportStep = () => {
    const loading = tripsStatus === 'loading' || (!asking && !showTrips && !nowhere);
    return (
      <FormSheetBody className="space-y-3">
        {tripsStatus === 'error' ? (
          <div className="space-y-3 rounded-[14px] bg-m-ic p-3">
            <p role="status" className="text-control text-m-muted">
              {t('dashboard.toast.loadError')}
            </p>
            <button type="button" className={SHEET_SECONDARY} onClick={retry}>
              {t('common.errorRetry')}
            </button>
          </div>
        ) : loading ? (
          <p role="status" className="flex items-center gap-2 rounded-[14px] bg-m-ic p-3 text-control text-m-muted">
            <Loader2 size={16} className="animate-spin" aria-hidden />
            {t(savingTrip == null ? 'common.loading' : 'common.saving')}
          </p>
        ) : asking && file ? (
          <LinkQuestion choices={choices} onPick={(use) => setPick({ file, choice: use })} />
        ) : nowhere ? (
          <p className="rounded-[14px] bg-m-ic p-3 text-control text-m-muted">{t('native.share.linkUnsupported')}</p>
        ) : (
          showTrips && (
            <TripPicker
              key={choice}
              trips={choice === 'link' ? collabTrips : trips}
              savingTrip={savingTrip}
              onPick={pickTrip}
            />
          )
        )}
      </FormSheetBody>
    );
  };

  const renderImportHeader = () => (
    <FormSheetHeader
      icon={link ? Link2 : FileText}
      leading={
        back && (
          <MIconBtn variant="neutral" size={40} ariaLabel={t('common.back')} onClick={back}>
            <ChevronLeft size={19} className="rtl:rotate-180" aria-hidden />
          </MIconBtn>
        )
      }
      title={title}
      subtitle={sourceName && <bdi>{sourceName}</bdi>}
      onClose={close}
      closeLabel={t('common.close')}
    />
  );

  return (
    <MSheet open={open} onClose={back ?? close} variant="bottom" ariaLabel={title} form>
      {renderImportHeader()}
      {renderImportStep()}
    </MSheet>
  );
}

function LinkQuestion({ choices, onPick }: { choices: LinkChoice[]; onPick: (choice: LinkChoice) => void }) {
  const { t } = useTranslation();
  const actions = {
    place: { Icon: MapPin, label: t('native.share.addPlace'), hint: t('native.share.addPlaceHint') },
    link: { Icon: Link2, label: t('native.share.saveLink'), hint: t('native.share.saveLinkHint') },
    booking: { Icon: ScanText, label: t('native.share.readBooking'), hint: t('native.share.readBookingHint') },
  };
  return (
    <div className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
      {choices.map((choice) => {
        const { Icon, label, hint } = actions[choice];
        return <ChoiceRow key={choice} icon={Icon} label={label} hint={hint} onClick={() => onPick(choice)} />;
      })}
    </div>
  );
}

function TripPicker({
  trips,
  savingTrip,
  onPick,
}: {
  trips: TripRow[];
  savingTrip: number | null;
  onPick: (id: number) => void;
}) {
  const { t, locale } = useTranslation();
  const [query, setQuery] = useState('');
  const matching = trips.filter((trip) => textMatchesSearch([trip.title], query));
  if (trips.length === 0)
    return <p className="rounded-[14px] bg-m-ic p-3 text-control text-m-muted">{t('native.share.noTrips')}</p>;

  return (
    <>
      {trips.length > 6 && (
        <label className={AMOUNT_FIELD_CLS}>
          <Search size={16} className="flex-none text-m-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            enterKeyHint="search"
            aria-label={t('common.search')}
            placeholder={t('common.search')}
            className="min-w-0 flex-1 bg-transparent py-2 text-control outline-none"
          />
        </label>
      )}
      <div className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
        {matching.map((trip) => (
          <ChoiceRow
            key={trip.id}
            icon={Luggage}
            label={trip.title}
            hint={formatDate(trip.start_date, locale)}
            busy={savingTrip === trip.id}
            disabled={savingTrip != null}
            onClick={() => onPick(trip.id)}
          />
        ))}
        {matching.length === 0 && (
          <p role="status" className="py-3 text-control text-m-muted">
            {t('collections.empty.noMatchTitle')}
          </p>
        )}
      </div>
    </>
  );
}

function ChoiceRow({
  icon: Icon,
  label,
  hint,
  busy,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint: string | null;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      className="flex min-h-12 w-full items-center gap-3 py-2 text-start disabled:opacity-60"
    >
      <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden>
        <Icon size={16} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block break-words text-control font-semibold text-m-ink">
          {label}
        </span>
        {hint && <span className="mt-0.5 block text-caption leading-snug text-m-muted">{hint}</span>}
      </span>
      {busy ? (
        <Loader2 size={16} className="flex-none animate-spin text-m-muted" aria-hidden />
      ) : (
        <ChevronRight size={16} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
      )}
    </button>
  );
}
