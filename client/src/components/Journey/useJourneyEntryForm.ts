import type { MapsAutocompleteResult } from '@trek/shared';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { journeyApi, mapsApi, weatherApi } from '../../api/client';
import { getCurrentPositionOnce } from '../../hooks/useGeolocation';
import { usePlaceLanguage } from '../../hooks/usePlaceLanguage';
import { usePlaceSuggestions } from '../../hooks/usePlaceSuggestions';
import { useTranslation } from '../../i18n';
import type { GalleryPhoto, JourneyEntry, JourneyPhoto, JourneyTrip } from '../../store/journeyStore';
import { getApiErrorMessage } from '../../types';
import { normalizeJourneyPhotos } from '../../utils/convertHeic';
import { localIsoDate } from '../../utils/localDate';
import { PlacesSession } from '../../utils/placesSession';
import type { ResilientResult, UploadProgress } from '../../utils/uploadQueue';
import { parseCoordinatePair } from '../Planner/PlaceFormModal.helpers';
import { useToast } from '../shared/Toast';
import type { ProviderPhotoGroup } from './JourneyDetailPageProviderPicker';
import { geoOnceErrorKey, isValidGeoPoint } from './journeyGeo';
import { journeyWeatherCategory } from './journeyWeather';
import { useEntryPhotoOrder } from './useEntryPhotoOrder';
import { useJourneyTripSuggestion } from './useJourneyTripSuggestion';

export type PendingProviderGroup = ProviderPhotoGroup & { provider: string };

export interface LocationResult {
  name: string;
  address?: string;
  /** Null for a suggestion while typing: its point comes with the details when it is picked. */
  lat: number | null;
  lng: number | null;
  placeId?: string;
}

export interface JourneyEntryFormOptions {
  entry: JourneyEntry;
  journeyId: number;
  trips: JourneyTrip[];
  galleryPhotos: GalleryPhoto[];
  onSave: (data: Record<string, unknown>, existingEntryId?: number) => Promise<number>;
  onUploadPhotos: (
    entryId: number,
    files: File[],
    cbs?: { onProgress?: (p: UploadProgress) => void }
  ) => Promise<ResilientResult<JourneyPhoto>>;
  onAddProviderPhotos?: (entryId: number, group: PendingProviderGroup) => Promise<void>;
  onDone: () => void;
  /** A viewer only reads the entry: no trip suggestion, no location probe. */
  readOnly?: boolean;
  /** Opened from quick capture: locate the traveller and fill in the place and the weather. */
  quickCapture?: boolean;
  /** Start an empty pros or cons list with one blank row to type into (the desktop dialog). */
  blankVerdictRow?: boolean;
  /** The form edits tags and a save sends them (the phone sheet). */
  withTags?: boolean;
  /** Moving the point alone, without renaming it, counts as an unsaved change (the desktop dialog). */
  dirtyOnCoordinates?: boolean;
  /** Show a failed "use my location" under the field (the phone sheet) instead of as a toast. */
  inlineLocateError?: boolean;
  /** Fill an empty weather field from the forecast once the place and day are known (the desktop dialog). */
  autoFillWeather?: boolean;
}

/** Joined non blank rows, the way a verdict list is compared with the saved one. */
const joinRows = (rows: string[]) => rows.filter((r) => r.trim()).join('\n');

/** The point a typed "lat, lng" names, read as the planner reads it; null for text or a pair off the globe. */
function typedPoint(query: string): { lat: number; lng: number } | null {
  const pair = parseCoordinatePair(query);
  const point = pair && { lat: Number(pair[0]), lng: Number(pair[1]) };
  return point && isValidGeoPoint(point) ? point : null;
}

/**
 * The journey entry form behind both the desktop editor dialog and the phone entry
 * sheet, which render their own markup over it: every field, the photo queue (uploads,
 * gallery links, provider photos) that only goes out on save, the location search and
 * "use my location", the verdict rows, and the save itself, which reuses the entry a
 * first save created when a later step of it fails (#1808).
 */
export function useJourneyEntryForm({
  entry,
  journeyId,
  trips,
  galleryPhotos,
  onSave,
  onUploadPhotos,
  onAddProviderPhotos,
  onDone,
  readOnly = false,
  quickCapture = false,
  blankVerdictRow = false,
  withTags = false,
  dirtyOnCoordinates = false,
  inlineLocateError = false,
  autoFillWeather = false,
}: JourneyEntryFormOptions) {
  const { t, language } = useTranslation();
  const placeLang = usePlaceLanguage();
  const toast = useToast();

  const initialRows = (rows: string[] | undefined) => (blankVerdictRow ? (rows?.length ? rows : ['']) : (rows ?? []));

  const [title, setTitle] = useState(entry.title || '');
  const [story, setStory] = useState(entry.story || '');
  const [entryDate, setEntryDate] = useState(entry.entry_date || localIsoDate());
  const [entryTime, setEntryTime] = useState(entry.entry_time?.slice(0, 5) || '');
  const [locationName, setLocationName] = useState(entry.location_name || '');
  const [locationLat, setLocationLat] = useState<number | null>(entry.location_lat ?? null);
  const [locationLng, setLocationLng] = useState<number | null>(entry.location_lng ?? null);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<LocationResult[]>([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [showLocationResults, setShowLocationResults] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const locationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Counts location lookups, so an answer that comes back after the field moved on is dropped.
  const locationSearchSeqRef = useRef(0);
  // The place the field held before a typed pair replaced it, put back once the text stops being a pair.
  const locationBeforePairRef = useRef<{ name: string; lat: number | null; lng: number | null } | null>(null);
  // The planner's typed-ahead search (usePlaceSuggestions): names and their place in the
  // user's language as the provider has them, billed as one session per search (#3003).
  const { autocomplete } = usePlaceSuggestions();
  const placesSessionRef = useRef(new PlacesSession());
  const suggestAbortRef = useRef<AbortController | null>(null);
  const [mood, setMood] = useState(entry.mood || '');
  const [weather, setWeather] = useState(entry.weather || '');
  // The icon the form filled in by itself (see the weather effect below). It is a
  // suggestion, not an edit, so leaving the dialog must not ask about it.
  const [suggestedWeather, setSuggestedWeather] = useState('');
  const [statsExcluded, setStatsExcluded] = useState(entry.stats_excluded ?? false);
  // The trip this day belongs to, when the journey does not follow it yet (#2265).
  const tripSuggestion = useJourneyTripSuggestion(
    journeyId,
    trips.map((tr) => tr.trip_id),
    entryDate,
    !readOnly
  );
  const [isDraft, setIsDraft] = useState(entry.is_draft ?? false);
  const [pros, setPros] = useState<string[]>(initialRows(entry.pros_cons?.pros));
  const [cons, setCons] = useState<string[]>(initialRows(entry.pros_cons?.cons));
  const [tags, setTags] = useState<string[]>(entry.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [photos, setPhotos] = useState<(JourneyPhoto | GalleryPhoto)[]>(entry.photos || []);
  // Drag a photo onto another's place, or send it to the front in one request (#824).
  const photoOrder = useEntryPhotoOrder(entry.id, photos, setPhotos);
  const canReorder = entry.id > 0 && photos.length > 1;
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  // Minting the preview URL inline in the markup would hand out a fresh blob on
  // every keystroke in the story field and never give one back.
  const pendingPreviews = useMemo(() => pendingFiles.map((f) => URL.createObjectURL(f)), [pendingFiles]);
  useEffect(
    () => () => {
      pendingPreviews.forEach((url) => URL.revokeObjectURL(url));
    },
    [pendingPreviews]
  );
  const [pendingLinkIds, setPendingLinkIds] = useState<number[]>([]);
  const [pendingProviderGroups, setPendingProviderGroups] = useState<PendingProviderGroup[]>([]);
  const [showGalleryPick, setShowGalleryPick] = useState(false);
  // Which verdict row to put the caret in after the next render. Enter adds a row
  // and the caret has to follow it, or the key does half a job.
  const verdictFocusRef = useRef<string | null>(null);
  // A save that creates the entry and then fails on the photos keeps the form open;
  // without the id of what was just created, the retry would create a second entry (#1808).
  const persistedEntryIdRef = useRef<number | null>(entry.id > 0 ? entry.id : null);

  const isDirty =
    title !== (entry.title || '') ||
    story !== (entry.story || '') ||
    entryDate !== (entry.entry_date || localIsoDate()) ||
    entryTime !== (entry.entry_time?.slice(0, 5) || '') ||
    locationName !== (entry.location_name || '') ||
    (dirtyOnCoordinates &&
      ((locationLat ?? null) !== (entry.location_lat ?? null) ||
        (locationLng ?? null) !== (entry.location_lng ?? null))) ||
    mood !== (entry.mood || '') ||
    (weather !== (entry.weather || '') && weather !== suggestedWeather) ||
    statsExcluded !== (entry.stats_excluded ?? false) ||
    isDraft !== (entry.is_draft ?? false) ||
    joinRows(pros) !== (entry.pros_cons?.pros ?? []).join('\n') ||
    joinRows(cons) !== (entry.pros_cons?.cons ?? []).join('\n') ||
    (withTags && tags.join('\n') !== (entry.tags ?? []).join('\n')) ||
    pendingFiles.length > 0 ||
    pendingLinkIds.length > 0 ||
    pendingProviderGroups.length > 0;

  const availableGalleryPhotos = galleryPhotos.filter((gp) => !photos.some((p) => p.id === gp.id));
  const queuedProviderPhotos = pendingProviderGroups.reduce((sum, group) => sum + group.assetIds.length, 0);

  const queueProviderPhotos = (provider: string, groups: ProviderPhotoGroup[]) => {
    setPendingProviderGroups((previous) => {
      const next = [...previous];
      for (const group of groups) {
        const index = next.findIndex((pick) => pick.provider === provider && pick.passphrase === group.passphrase);
        const existing = next[index];
        if (!existing) {
          next.push({ ...group, provider });
          continue;
        }
        const assets = new Map(existing.assetIds.map((id, i) => [id, existing.mediaTypes?.[i] ?? 'image']));
        group.assetIds.forEach((id, i) => {
          if (!assets.has(id)) assets.set(id, group.mediaTypes?.[i] ?? 'image');
        });
        next[index] = { ...existing, assetIds: [...assets.keys()], mediaTypes: [...assets.values()] };
      }
      return next;
    });
  };

  /** The provider assets already on the entry or queued for it, so the picker can mark them. */
  const providerAssetIds = (provider: string | null): Set<string> => {
    const ids = new Set<string>();
    if (!provider) return ids;
    photos.forEach((photo) => {
      if (photo.provider === provider && photo.asset_id) ids.add(photo.asset_id);
    });
    pendingProviderGroups.forEach((group) => {
      if (group.provider === provider) group.assetIds.forEach((assetId) => ids.add(assetId));
    });
    return ids;
  };

  const contextLocation = isValidGeoPoint({ lat: locationLat ?? Number.NaN, lng: locationLng ?? Number.NaN })
    ? { lat: locationLat!, lng: locationLng!, name: locationName || undefined }
    : null;

  // The route switch belongs to an entry that is a stop, or was one: an entry
  // without a point was never on the route, and a new one is not on it yet.
  const offersStatsToggle = entry.id > 0 && (contextLocation != null || !!entry.stats_excluded);

  // Quick capture locates the traveller once and names the spot and the weather there.
  useEffect(() => {
    if (!quickCapture || readOnly || entry.location_lat != null || entry.location_lng != null) return;

    let active = true;
    setLocating(true);
    getCurrentPositionOnce({ enableHighAccuracy: true, maximumAge: 60_000, timeout: 10_000 }).then(
      async (pos) => {
        if (!active) return;
        setLocationLat(pos.lat);
        setLocationLng(pos.lng);

        const [placeResult, weatherResult] = await Promise.allSettled([
          mapsApi.reverse(pos.lat, pos.lng, placeLang),
          weatherApi.getCurrent(pos.lat, pos.lng, language),
        ]);
        if (!active) return;
        if (placeResult.status === 'fulfilled') {
          setLocationName(placeResult.value.name || placeResult.value.address || '');
        }
        if (weatherResult.status === 'fulfilled' && !weatherResult.value.error) {
          setWeather(
            (current) => current || journeyWeatherCategory(weatherResult.value.main, weatherResult.value.description)
          );
        }
        setLocating(false);
      },
      (err) => {
        if (!active) return;
        setLocationError(t(geoOnceErrorKey(err)));
        setLocating(false);
      }
    );

    return () => {
      active = false;
    };
  }, [quickCapture, readOnly, entry.location_lat, entry.location_lng, entry.entry_date, t, language, placeLang]);

  /**
   * Fill the weather in from the forecast once the entry knows where and when. The
   * date decides the source on the server: today comes from the forecast, a backdated
   * day from the ERA5 archive, so writing up last Tuesday gets last Tuesday's weather.
   *
   * Only ever fills an empty field, and each place and day is tried once, so a cleared
   * icon stays cleared and a chosen one is never overwritten. The tried place and day
   * are forgotten on unmount only, so StrictMode's mount, cleanup, mount in development
   * asks again, while picking or clearing an icon does not.
   */
  const weatherTriedRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      weatherTriedRef.current = null;
    },
    []
  );
  useEffect(() => {
    if (!autoFillWeather) return;
    if (typeof locationLat !== 'number' || typeof locationLng !== 'number') return;
    if (weather) return;
    const key = `${locationLat.toFixed(3)},${locationLng.toFixed(3)},${entryDate}`;
    if (weatherTriedRef.current === key) return;
    weatherTriedRef.current = key;

    let active = true;
    weatherApi
      .get(locationLat, locationLng, entryDate, language)
      .then((result) => {
        // An error shaped answer carries no `main`, and the dev only schema check
        // does not stop it reaching here in production.
        if (!active || !result || result.error || typeof result.main !== 'string') return;
        const category = journeyWeatherCategory(result.main, result.description ?? '');
        // No need to re-check the field: picking an icon while the request was out
        // re-runs this effect, whose cleanup has already set `active` to false.
        setSuggestedWeather(category);
        setWeather(category);
      })
      .catch(() => {
        /* no weather is a fine outcome for a journal entry */
      });
    return () => {
      active = false;
    };
  }, [autoFillWeather, locationLat, locationLng, entryDate, weather, language]);

  /**
   * Enter in a pro or con opens the next one, directly below the one you are in, so a
   * list of short things needs no button press between every item (#2299).
   */
  const addVerdictRow = (list: 'pros' | 'cons', index: number) => {
    const [values, setValues] = list === 'pros' ? ([pros, setPros] as const) : ([cons, setCons] as const);
    const next = [...values];
    next.splice(index + 1, 0, '');
    setValues(next);
    verdictFocusRef.current = `${list}-${index + 1}`;
  };

  /** Give the caret to the row `addVerdictRow` just made, once React has drawn it. */
  const verdictRowRef = (key: string) => (el: HTMLInputElement | null) => {
    if (el && verdictFocusRef.current === key) {
      verdictFocusRef.current = null;
      el.focus();
    }
  };

  const addTag = () => {
    // Trailing commas dropped by a scan, not /,+$/: an unanchored ,+ before $ has to
    // retry from every comma in the run, so a pasted string of them freezes the tab.
    const trimmed = tagInput.trim();
    let end = trimmed.length;
    while (end > 0 && trimmed[end - 1] === ',') end--;
    const value = trimmed.slice(0, end);
    if (!value) return;
    if (!tags.includes(value)) setTags((prev) => [...prev, value]);
    setTagInput('');
  };

  const handleSave = async () => {
    setSaving(true);
    // A pair saved before typing paused is still the place the field shows.
    const typed = typedPoint(locationQuery);
    try {
      const entryId = await onSave(
        {
          title: title || null,
          story: story || null,
          entry_date: entryDate,
          entry_time: entryTime || null,
          location_name: typed ? `${typed.lat}, ${typed.lng}` : locationName || null,
          location_lat: typed ? typed.lat : locationLat,
          location_lng: typed ? typed.lng : locationLng,
          stats_excluded: offersStatsToggle ? statsExcluded : undefined,
          is_draft: isDraft,
          mood: mood || null,
          weather: weather || null,
          ...(withTags ? { tags: tags.filter((tag) => tag.trim()) } : {}),
          pros_cons: { pros: pros.filter((p) => p.trim()), cons: cons.filter((c) => c.trim()) },
          // An explicit Save is the user saying this suggestion is now their entry;
          // it does not need a story to earn that (#2008).
          type: entry.type === 'skeleton' ? 'entry' : undefined,
        },
        persistedEntryIdRef.current ?? undefined
      );
      if (entryId > 0) persistedEntryIdRef.current = entryId;
      // Upload the queued files once the entry exists.
      if (pendingFiles.length > 0 && entryId) {
        const toUpload = pendingFiles;
        setUploadProgress({ done: 0, total: toUpload.length });
        try {
          const { failed } = await onUploadPhotos(entryId, toUpload, {
            onProgress: (p) => setUploadProgress({ done: p.done, total: p.total }),
          });
          setPendingFiles(failed);
          if (failed.length > 0) {
            toast.error(
              t('journey.editor.uploadPartialFailed', { failed: String(failed.length), total: String(toUpload.length) })
            );
          }
        } catch (err) {
          toast.error(getApiErrorMessage(err, t('journey.editor.uploadFailed')));
        } finally {
          setUploadProgress(null);
        }
      }
      // Link the gallery photos picked before the save.
      if (pendingLinkIds.length > 0 && entryId) {
        for (const photoId of pendingLinkIds) {
          try {
            await journeyApi.linkPhoto(entryId, photoId);
          } catch {
            /* the linked photo stays in the gallery */
          }
        }
      }
      if (pendingProviderGroups.length > 0 && entryId && onAddProviderPhotos) {
        const failed: PendingProviderGroup[] = [];
        for (const group of pendingProviderGroups) {
          try {
            await onAddProviderPhotos(entryId, group);
          } catch {
            failed.push(group);
          }
        }
        if (failed.length > 0) {
          // Keep the form open with the failed groups queued so the next save
          // retries them instead of losing the selection.
          setPendingProviderGroups(failed);
          toast.error(
            t('journey.editor.externalPhotosPartialFailed', {
              failed: String(failed.length),
              total: String(pendingProviderGroups.length),
            })
          );
          return;
        }
        setPendingProviderGroups([]);
      }
      onDone();
    } catch (err) {
      // Neither the page callback nor journeyStore toasts, so without this the
      // whole entry just fails to save with no sign of it.
      toast.error(getApiErrorMessage(err, t('journey.settings.saveFailed')));
      return;
    } finally {
      setSaving(false);
    }
  };

  /** A gallery photo picked for the entry: linked at once to a saved entry, queued for a new one. */
  const pickGalleryPhoto = async (gp: GalleryPhoto) => {
    if (entry.id > 0) {
      try {
        const linked = await journeyApi.linkPhoto(entry.id, gp.id);
        if (linked) setPhotos((prev) => [...prev, linked]);
      } catch {
        /* keep the picker open on failure */
      }
    } else {
      setPendingLinkIds((prev) => [...prev, gp.id]);
      setPhotos((prev) => [...prev, gp]);
    }
  };

  /** A photo taken off the entry; its gallery row is kept. */
  const removePhoto = async (p: JourneyPhoto | GalleryPhoto) => {
    setPhotos((prev) => prev.filter((x) => x.id !== p.id));
    if (entry.id > 0) {
      try {
        await journeyApi.unlinkPhoto(entry.id, p.id);
      } catch {
        /* refreshed on the next load */
      }
    } else {
      setPendingLinkIds((prev) => prev.filter((id) => id !== p.id));
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    // Queue files locally until Save so cancel and close actually discard.
    const normalized = await normalizeJourneyPhotos(files);
    setPendingFiles((prev) => [...prev, ...normalized]);
  };

  const searchLocation = (query: string) => {
    setLocationQuery(query);
    if (locationTimerRef.current) clearTimeout(locationTimerRef.current);
    const seq = ++locationSearchSeqRef.current;
    // An emptied field removes the place instead of falling back to the stored one (#2615).
    if (!query.trim()) {
      locationBeforePairRef.current = null;
      setLocationName('');
      setLocationLat(null);
      setLocationLng(null);
      setLocationResults([]);
      setLocationSearching(false);
      setShowLocationResults(false);
      return;
    }
    // A typed "lat, lng" is the point itself, as in the planner: no lookup, and the
    // pair names the place, the way "use my location" names one before its reverse
    // geocode. A pair outside the globe is searched like any other text. The point is
    // only taken once typing pauses, so "12 5" on the way to "12 5th Avenue" or
    // "-33.86;1" on the way to "-33.86;151.2" never becomes the place or asks for its
    // weather, and text that stops being a pair puts the earlier place back.
    const point = typedPoint(query);
    if (!point && locationBeforePairRef.current) {
      const before = locationBeforePairRef.current;
      locationBeforePairRef.current = null;
      setLocationName(before.name);
      setLocationLat(before.lat);
      setLocationLng(before.lng);
    }
    if (point) {
      suggestAbortRef.current?.abort();
      setLocationResults([]);
      setLocationSearching(false);
      setShowLocationResults(false);
      const before = { name: locationName, lat: locationLat, lng: locationLng };
      locationTimerRef.current = setTimeout(() => {
        if (seq !== locationSearchSeqRef.current) return;
        locationBeforePairRef.current ??= before;
        placesSessionRef.current.end();
        setLocationName(`${point.lat}, ${point.lng}`);
        setLocationLat(point.lat);
        setLocationLng(point.lng);
      }, 400);
      return;
    }
    setShowLocationResults(true);
    if (query.trim().length < 2) {
      setLocationResults([]);
      return;
    }
    locationTimerRef.current = setTimeout(async () => {
      setLocationSearching(true);
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;
      try {
        // Suggestions first, as the planner does; the full search when they bring nothing.
        const suggested = await autocomplete(
          query,
          placeLang,
          undefined,
          controller.signal,
          placesSessionRef.current.current()
        )
          .then((r): MapsAutocompleteResult['suggestions'] => r.suggestions ?? [])
          .catch((): MapsAutocompleteResult['suggestions'] => []);
        if (seq !== locationSearchSeqRef.current) return;
        if (suggested.length > 0) {
          setLocationResults(
            suggested.slice(0, 6).map((sg) => ({
              name: sg.mainText,
              address: sg.secondaryText || undefined,
              lat: sg.lat ?? null,
              lng: sg.lng ?? null,
              placeId: sg.placeId,
            }))
          );
          return;
        }
        const res = await mapsApi.search(query, placeLang);
        if (seq !== locationSearchSeqRef.current) return;
        setLocationResults(
          (res.places || [])
            .slice(0, 6)
            .map((p: { name: string; address?: string; lat: number | string; lng: number | string }) => ({
              name: p.name,
              address: p.address,
              lat: Number(p.lat),
              lng: Number(p.lng),
            }))
        );
      } catch {
        if (seq === locationSearchSeqRef.current) setLocationResults([]);
      } finally {
        if (seq === locationSearchSeqRef.current) setLocationSearching(false);
      }
    }, 400);
  };

  const pickLocation = (r: LocationResult) => {
    const seq = ++locationSearchSeqRef.current;
    locationBeforePairRef.current = null;
    setLocationSearching(false);
    setLocationName(r.name);
    setLocationLat(r.lat);
    setLocationLng(r.lng);
    setLocationQuery('');
    setShowLocationResults(false);
    setLocationResults([]);
    if (r.lat != null && r.lng != null) {
      placesSessionRef.current.end();
      return;
    }
    // A suggestion names the place; its point comes with the details, which close the session.
    if (!r.placeId) return;
    void mapsApi
      .details(r.placeId, placeLang, placesSessionRef.current.peek())
      .then((res) => {
        if (seq !== locationSearchSeqRef.current) return;
        const place = res.place;
        if (place?.lat == null || place?.lng == null) return;
        setLocationLat(Number(place.lat));
        setLocationLng(Number(place.lng));
      })
      .catch(() => {
        // The name stays without a point, as a typed one would; the map simply has no pin for it.
        if (seq === locationSearchSeqRef.current) setLocationLat(null);
      })
      .finally(() => placesSessionRef.current.end());
  };

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    if (inlineLocateError) setLocationError('');
    try {
      const pos = await getCurrentPositionOnce();
      // Fill coordinates right away; the name is refined below once the
      // reverse geocode comes back.
      const fallbackName = `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
      if (locationTimerRef.current) clearTimeout(locationTimerRef.current);
      locationSearchSeqRef.current++;
      locationBeforePairRef.current = null;
      setLocationSearching(false);
      setLocationLat(pos.lat);
      setLocationLng(pos.lng);
      setLocationName(fallbackName);
      setLocationQuery('');
      setLocationResults([]);
      setShowLocationResults(false);
      try {
        const data = await mapsApi.reverse(pos.lat, pos.lng, placeLang);
        const name = data.name || data.address;
        // Only replace the coordinate fallback; don't clobber a search result
        // the user may have picked while the reverse call was in flight.
        if (name) setLocationName((prev) => (prev === fallbackName ? name : prev));
      } catch {
        /* best effort: keep the coordinate fallback */
      }
    } catch (err) {
      if (inlineLocateError) setLocationError(t(geoOnceErrorKey(err)));
      else toast.error(t(geoOnceErrorKey(err)));
    } finally {
      setLocating(false);
    }
  };

  return {
    title,
    setTitle,
    story,
    setStory,
    entryDate,
    setEntryDate,
    entryTime,
    setEntryTime,
    locationName,
    locationLat,
    locationLng,
    locationQuery,
    locationResults,
    locationSearching,
    showLocationResults,
    setShowLocationResults,
    locating,
    locationError,
    mood,
    setMood,
    weather,
    setWeather,
    statsExcluded,
    setStatsExcluded,
    tripSuggestion,
    isDraft,
    setIsDraft,
    pros,
    setPros,
    cons,
    setCons,
    tags,
    setTags,
    tagInput,
    setTagInput,
    saving,
    uploadProgress,
    photos,
    photoOrder,
    canReorder,
    pendingFiles,
    setPendingFiles,
    pendingPreviews,
    pendingProviderGroups,
    setPendingProviderGroups,
    queueProviderPhotos,
    showGalleryPick,
    setShowGalleryPick,
    isDirty,
    availableGalleryPhotos,
    queuedProviderPhotos,
    providerAssetIds,
    contextLocation,
    offersStatsToggle,
    addVerdictRow,
    verdictRowRef,
    addTag,
    handleSave,
    handleFileChange,
    pickGalleryPhoto,
    removePhoto,
    searchLocation,
    pickLocation,
    handleUseCurrentLocation,
  };
}
