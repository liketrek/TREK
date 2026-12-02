import type { PlaceClientOrigin, PlaceOpeningHours, RoadtripStopType, TourListItem } from '@trek/shared';
import { guessCategoryId } from '@trek/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocationBias } from '../../hooks/useLocationBias';
import { useTranslation } from '../../i18n';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useCanDo } from '../../store/permissionsStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTripAddonEnabled } from '../../store/tripAddonsStore';
import { useTripStore } from '../../store/tripStore';
import type { Assignment, BudgetItem, Category, Place } from '../../types';
import { DEFAULT_SERVICE_KIND, serviceStopChoice, type ServiceStopMode } from '../Roadtrip/manualStop';
import { STOP_KIND_BY_KEY } from '../Roadtrip/stopKinds';
import { useToast } from '../shared/Toast';
import type { BookingExpenseRequest } from './BookingCostsSection.types';
import {
  DEFAULT_FORM,
  endsBeforeStart,
  findDuplicatePlace,
  formPin,
  mergeResult,
  placeEditForm,
  placeFormPayload,
  prefillForm,
  savedCategoryId,
  type PlaceFormData,
  type PlacePrefill,
} from './PlaceFormModal.helpers';
import { useNewCategory, usePlaceForm } from './usePlaceForm';
import { usePlaceImageField } from './usePlaceImageField';
import { usePlaceRefresh } from './usePlaceRefresh';
import { usePlaceSearch } from './usePlaceSearch';
import { usePlaceTags } from './usePlaceTags';

// The submit payload mirrors the form, but lat/lng are parsed to numbers and
// category_id is normalised, plus any files chosen before the place existed.
export interface PlaceSubmitData extends Omit<PlaceFormData, 'lat' | 'lng' | 'category_id'> {
  lat: number | null;
  lng: number | null;
  category_id: string | null;
  _pendingFiles?: File[];
  /**
   * Where a road-trip service stop belongs on the drive, worked out from the
   * coordinates being saved. Travels the same way `_pendingFiles` does: the planner
   * reads it, strips it, and assigns the new place at that position.
   */
  _serviceStop?: { dayId: number; position: number; offRouteKm: number } | null;
}

interface PlaceProposal {
  initialForm: PlaceFormData;
  existing: boolean;
  dayId: number | null;
  disabled: boolean;
  onPreview: (form: PlaceFormData) => void;
  onSave: (form: PlaceFormData) => void;
}

interface PlaceFormModalBaseProps {
  isOpen: boolean;
  onClose: () => void;
  place: Place | null;
  prefillCoords?:
    (PlacePrefill & { stop_type?: RoadtripStopType | null; duration_minutes?: number; category?: string }) | null;
  tripId: number;
  categories: Category[];
  onCategoryCreated?: (category: { name: string; color?: string; icon?: string }) => Promise<Category> | undefined;
  assignmentId: number | null;
  dayAssignments?: Assignment[];
  /** Mobile keeps the untouched single-column form; desktop adds the saved-place
   *  picker column when the Collections addon is enabled. Sourced from the trip
   *  planner's useIsPhone(). */
  isMobile?: boolean;
  /** Opens the Costs editor for this place's linked expense (#1298) — the same
   *  seam the booking and transport modals use. */
  onOpenExpense?: (req: BookingExpenseRequest) => void;
  /**
   * Turns this into the form a road trip's service stop is added on: the category
   * control becomes the kind of stop, the costs section goes, and a row asks which leg
   * of the drive it belongs on. Absent, nothing about the form changes.
   */
  serviceStop?: ServiceStopMode | null;
  /** Road trip mode is on, where a visit's End is when the drive leaves it. */
  roadtripActive?: boolean;
  /** TIME-02: the tour this place is, whose end the time fields work out from its start; absent for a plain place. */
  tour?: TourListItem | null;
}

export type PlaceFormModalProps = PlaceFormModalBaseProps &
  (
    | { proposal: PlaceProposal; onSave?: never }
    | { proposal?: never; onSave: (data: PlaceSubmitData, files?: File[]) => Promise<{ id: number } | void> | void }
  );

/** Place create/edit form state: maps search + Google-URL resolve + autocomplete,
 * category creation, file attachments and submit. Keeps PlaceFormModal a thin
 * render over the form fields. */
export function usePlaceFormModal(props: PlaceFormModalProps) {
  const {
    isOpen,
    onClose,
    onSave,
    place,
    prefillCoords,
    tripId,
    categories,
    onCategoryCreated,
    assignmentId,
    dayAssignments = [],
    isMobile = false,
    onOpenExpense,
    serviceStop = null,
    proposal,
  } = props;
  // Hidden while the addon is off, because the kinds only mean anything to the road trip
  // rail: on an instance without it they would be six labels that change nothing.
  const distanceUnit = useSettingsStore((s) => s.settings.distance_unit) || 'metric';
  const toast = useToast();
  const { t, locale } = useTranslation();
  const { placesEnrichEnabled } = useAuthStore();
  const can = useCanDo();
  const timeFormat = useSettingsStore((s) => s.settings.time_format) || '24h';
  const tripObj = useTripStore((s) => s.trip);
  const canUploadFiles = !proposal && can('file_upload', tripObj);
  const collectionsEnabled = useAddonStore((s) => s.isEnabled('collections'));
  const isBudgetEnabled = useTripAddonEnabled(tripId, 'budget');
  const deleteBudgetItem = useTripStore((s) => s.deleteBudgetItem);
  const {
    form,
    setForm,
    autoFilledRef,
    pendingFiles,
    addFilesFromInput,
    removeFile,
    handlePaste,
    isSaving,
    setIsSaving,
    duplicateWarning,
    detailsSelection,
    setDetailsSelection,
    openForm,
    handleChange: changeField,
    pickImage,
    adoptDescription,
    warnIfDuplicate,
    pendingImage,
    stageUpload,
    stageAttached,
    removeImage,
  } = usePlaceForm({ t, toast, canUploadFiles, initialForm: proposal?.initialForm });
  const image = usePlaceImageField({
    place,
    imageUrl: form.image_url,
    pendingImage,
    canUploadFiles,
    stageUpload,
    stageAttached,
    removeImage,
  });
  const tagField = usePlaceTags({ tripId, place, tags: form.tags, setForm, t, toast });
  // The index the picked place came from, as its row named it, shown as a pill
  // in the head band. Null for a place typed by hand or taken from the saved list.
  const [pickedSource, setPickedSource] = useState<string | null>(null);
  // Whether the category was preselected from a search result rather than chosen, so
  // the next pick may replace it and a hand choice is never overwritten (#2282).
  const categoryGuessedRef = useRef(false);
  const guessedCategory = (result: Record<string, unknown>): string => {
    const saved = savedCategoryId(result, categories || []); // a collection's place keeps its own (#3074)
    const id = saved ? null : guessCategoryId(result, categories || []);
    categoryGuessedRef.current = id != null;
    return saved ?? (id != null ? String(id) : '');
  };
  // The hours the details column looked up, as a week the contact block can take over (#2472).
  const [detailsHours, setDetailsHours] = useState<PlaceOpeningHours | null>(null);
  /**
   * The leg of the drive the traveller picked, or empty while the projection's own
   * answer stands. Empty rather than seeded, because there is nothing to project onto
   * until a place has been chosen and the answer has to follow the coordinates.
   */
  const [serviceStopLeg, setServiceStopLeg] = useState('');
  const fileRef = useRef(null);
  // Set right before submit when the user clicked create/edit expense — the
  // place has to exist before an expense can point at it (see ReservationModal).
  const expenseIntentRef = useRef<{ editItem?: BudgetItem; create?: boolean } | null>(null);
  const newCategory = useNewCategory({
    variant: 'dialog',
    create: (category) => onCategoryCreated?.(category),
    onCreated: (categoryId) => setForm((prev) => ({ ...prev, category_id: categoryId })),
    t,
    toast,
  });

  useEffect(() => {
    categoryGuessedRef.current = false;
    let next: PlaceFormData;
    if (proposal) {
      const { initialForm } = proposal;
      const pin = formPin(initialForm);
      const details = pin && {
        ...pin,
        name: initialForm.name,
        address: initialForm.address,
        website: initialForm.website,
        phone: initialForm.phone,
        osm_id: initialForm.osm_id,
        google_place_id: initialForm.google_place_id,
        google_ftid: initialForm.google_ftid,
        amap_poi_id: initialForm.amap_poi_id,
      };
      openForm(initialForm, null, details);
      return;
    } else if (place) {
      const assignment = assignmentId ? dayAssignments.find((a) => a.id === assignmentId) : null;
      next = placeEditForm(place, assignment, {
        // Shown in the contact block now (#2472), so an edit carries what is there.
        phone: place.phone || '',
        email: place.email || '',
        opening_hours: place.opening_hours || '',
        // Carried through every edit. Without it, opening a fuel stop to fix a typo
        // submits an empty kind and turns it back into a numbered destination.
        // duration_minutes deliberately stays out: how long a stay takes belongs to the
        // rail's own dialog, and sending it from here would overwrite what was set there.
        stop_type: place.stop_type ?? null,
      });
    } else if (prefillCoords) {
      next = prefillForm(prefillCoords, {
        category_id: guessedCategory(prefillCoords),
        stop_type: prefillCoords.stop_type ?? null,
        duration_minutes: prefillCoords.duration_minutes,
      });
    } else if (serviceStop) {
      // A stop on a drive is a kind and a dwell before it is anything else, so the form
      // opens on one rather than on nothing: a service stop left without a kind is a
      // numbered destination that counts in every total, which is the very thing this
      // path exists to avoid. Read out of the closure rather than watched, because the
      // mode is fixed for the life of one opening and a rebuilt drive must not reset a
      // half-filled form.
      // What the corridor panel was looking for when the button was pressed, because
      // that is the traveller's own answer to what they are adding; only a panel with
      // nothing selected falls back to the constant. The dwell follows the kind, the
      // same way picking one by hand moves it.
      const kind = serviceStop.defaultKind ?? DEFAULT_SERVICE_KIND;
      next = {
        ...DEFAULT_FORM,
        stop_type: kind,
        duration_minutes: STOP_KIND_BY_KEY[kind].defaultMinutes,
      };
    } else {
      next = DEFAULT_FORM;
    }
    // The column follows whatever the dialog was opened with, not only a search
    // pick: a POI tapped on the map and a right-click place arrive as
    // prefillCoords, and editing an existing place arrives as `place`.
    openForm(next, place, prefillCoords);
    setServiceStopLeg('');
    setPickedSource(null);
    // A fresh dialog owns no intention either. The ref is armed by a click on the Costs
    // section and spent by the save that follows it; a save that never happened leaves it
    // armed, and the next opening would consume it for a place nobody linked an expense
    // to. In service-stop mode that opening has no Costs section at all, so the editor
    // would arrive out of nowhere, on a petrol stop, filed as an activity.
    expenseIntentRef.current = null;
    // dayAssignments is a fresh array each render; read it at open-time only and
    // re-run on identity changes (place/assignmentId/open), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, prefillCoords, isOpen, assignmentId]);

  const places = useTripStore((s) => s.places);
  const tripDays = useTripStore((s) => s.days);
  // Where the trip is happening — the hint that tells the search which of a
  // thousand identically named places is meant. Autocomplete wants a box, the
  // search wants a point; both are derived from the same places.
  const { box: locationBias } = useLocationBias();

  /**
   * The one point every pick flows through, so the detail column hangs here: a
   * search row, a suggestion's place, or a place from the saved-place picker.
   * `label` is the name the picked row's badge carried; a saved place names none.
   */
  const applyPickedPlace = (result: Record<string, unknown>, label: string | null) => {
    setForm((prev) => {
      const merged = mergeResult(prev, result, autoFilledRef.current);
      if (prev.category_id && !categoryGuessedRef.current) return merged;
      return { ...merged, category_id: guessedCategory(result) };
    });
    setPickedSource(label);
    // A new pick drops whatever hero image belonged to the previous place.
    const lat = Number(result.lat);
    const lng = Number(result.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setDetailsSelection({
        placeId: (result.google_place_id || result.amap_poi_id || result.osm_id || undefined) as string | undefined,
        lat,
        lng,
        name: (result.name as string) || '',
        // Hand the record along: the server needs the same OSM tags, and
        // looking them up again costs an Overpass round trip it can skip.
        details: result,
      });
      setForm((prev) => ({ ...prev, image_url: undefined }));
    }
  };

  const search = usePlaceSearch({
    variant: 'dialog',
    locationBias,
    t,
    toast,
    // The planner keeps this dialog mounted while it is closed (the shell only
    // stops drawing it), so the search block is reset when it closes, apart from
    // the opening effect above: that one also reruns while the dialog is open, when
    // a right-click's reverse lookup fills prefillCoords, and must not wipe a
    // search the user has started since.
    open: isOpen,
    onPlace: applyPickedPlace,
    onSuggestionName: (name) => setForm((prev) => ({ ...prev, name })),
    onMapLink: (resolved) => {
      setForm((prev) => ({
        ...prev,
        name: resolved.name || prev.name,
        address: resolved.address || prev.address,
        lat: String(resolved.lat),
        lng: String(resolved.lng),
        google_ftid: resolved.google_ftid || prev.google_ftid,
      }));
      // The fields are the link's now, not the last picked result's.
      setPickedSource(null);
    },
  });
  const refresh = usePlaceRefresh({ place, form, language: search.language });

  /**
   * What a stop on a drive might be a second copy of, said while the form is being filled.
   *
   * By the map record and by where it stands, never by its name: two Arals on one
   * motorway are two petrol stations, and a check that called them one refused the save
   * the first time it was pressed. This one refuses nothing: it is a note beside the
   * name, and the reader decides.
   */
  const serviceStopDuplicate = useMemo(() => {
    if (!serviceStop || place) return null;
    return findDuplicatePlace(form, places, { byName: false, byOsmId: true })?.name ?? null;
  }, [serviceStop, place, form, places]);

  const handleChange = (field: string, value: string, origin?: PlaceClientOrigin) => {
    if (field === 'category_id') categoryGuessedRef.current = false;
    changeField(field, value, origin);
  };

  // What is around the pin the form holds (#976).
  const pin = formPin(form);
  const handleNearby = () => search.searchNearby(pin);

  /**
   * The kind of stop, and with it how long that kind usually takes.
   *
   * Picking a kind is also picking a dwell, until the user says otherwise: a charge is
   * not a fuel stop. Only ever called for a kind that is not already on, so a dwell set
   * by hand survives a second click on the same pill.
   */
  const handleStopKind = useCallback(
    (kind: RoadtripStopType) => {
      setForm((prev) => ({ ...prev, stop_type: kind, duration_minutes: STOP_KIND_BY_KEY[kind].defaultMinutes }));
    },
    [setForm]
  );

  const handleStopMinutes = useCallback(
    (minutes: number) => {
      setForm((prev) => ({ ...prev, duration_minutes: minutes }));
    },
    [setForm]
  );

  const hasTimeError = !!(place || proposal) && endsBeforeStart(form.place_time, form.end_time);
  const previewDraft = proposal?.onPreview;
  useEffect(() => {
    if (isOpen) previewDraft?.(form);
  }, [form, isOpen, previewDraft]);

  const saveProposal = (draft: PlaceProposal) => {
    if (draft.disabled || hasTimeError) return;
    try {
      draft.onSave(form);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('places.saveError'));
    }
  };

  const openExpenseAfterSave = (saved: { id: number } | void) => {
    const intent = expenseIntentRef.current;
    expenseIntentRef.current = null;
    const savedId = (saved && 'id' in saved ? saved.id : null) ?? place?.id ?? null;
    if (!intent || !onOpenExpense || !savedId) return;
    if (intent.editItem) onOpenExpense({ editItem: intent.editItem });
    else onOpenExpense({ prefill: { placeId: savedId, name: form.name.trim(), category: 'activities' } });
  };

  const handleSubmit = async (e?: { preventDefault?: () => void }) => {
    e?.preventDefault?.();
    if (!form.name.trim()) {
      // Nothing was saved, so an expense intent from a previous click is stale —
      // otherwise the next plain Save would open a Costs editor out of nowhere.
      expenseIntentRef.current = null;
      toast.error(t('places.nameRequired'));
      return;
    }
    if (proposal) return saveProposal(proposal);
    // #1152: only for new places, and only on the first attempt — a second click
    // (with the warning already showing) is the explicit "add anyway" confirmation.
    //
    // Never for a stop on a drive. Most of what that check catches is a repeated name,
    // and on a motorway a repeated name is the normal case: the second Aral is four
    // hundred kilometres from the first and is a different petrol station. The popup this
    // path replaced compared the OSM object for exactly that reason and never gated the
    // save on it, only noted it. So the note is shown beside the name while the form is
    // being filled (see serviceStopDuplicate), which is the earlier word anyway, and the
    // press that saves is the press that saves.
    if (!place && !serviceStop && !duplicateWarning && warnIfDuplicate(places)) {
      // Nothing was saved, so an expense intent from a previous click is stale, and
      // the next plain Save would otherwise open a Costs editor out of nowhere.
      expenseIntentRef.current = null;
      return;
    }
    setIsSaving(true);
    try {
      const ctxAssignment = assignmentId ? dayAssignments.find((a) => a.id === assignmentId) : null;
      const payload = placeFormPayload(
        form,
        pendingFiles,
        ctxAssignment,
        (lat, lng) => ({
          // An explicit null is how a stop stops being a fuel stop; the service reads it
          // that way rather than as "leave alone", which is what a missing key means.
          stop_type: form.stop_type || null,
          // Only on the way in, and only with a kind: it is the popup's suggestion for how
          // long that kind of pause takes. On an edit it is left out entirely, because the
          // stay belongs to the rail's dialog and sending it here would overwrite it.
          ...(!place && form.stop_type && form.duration_minutes ? { duration_minutes: form.duration_minutes } : {}),
          // Where on the drive it goes, worked out HERE and not when the dialog opened: a
          // stop added by hand has no coordinates at all until a place has been chosen in
          // it, so the answer has to follow what is actually being saved.
          ...(serviceStop ? { _serviceStop: serviceStopChoice(serviceStop, lat, lng, serviceStopLeg).placement } : {}),
        }),
        pendingImage
      );
      const saved = await onSave?.(payload);
      // Open the Costs editor for the saved place when the user asked to
      // create/edit its linked expense — gated on an id, so a create that the
      // server refused never opens an editor pointing at nothing (#1298).
      openExpenseAfterSave(saved);
      onClose();
    } catch (err: unknown) {
      // The save did not happen, so the intent behind it cannot be honoured: the place
      // the expense would point at does not exist. Left armed it would ride along to
      // whatever the next press saves.
      expenseIntentRef.current = null;
      toast.error(err instanceof Error ? err.message : t('places.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateExpense = () => {
    expenseIntentRef.current = { create: true };
    void handleSubmit();
  };
  const handleEditExpense = (item: BudgetItem) => {
    expenseIntentRef.current = { editItem: item };
    void handleSubmit();
  };
  const handleRemoveExpense = async (item: BudgetItem) => {
    try {
      await deleteBudgetItem(Number(tripId), item.id);
    } catch {
      toast.error(t('common.unknownError'));
    }
  };

  return {
    isOpen,
    onClose,
    place,
    prefillCoords,
    categories,
    assignmentId,
    dayAssignments,
    dayNumber: proposal
      ? (tripDays.find((day) => day.id === proposal.dayId)?.day_number ?? null)
      : dayNumberOf(assignmentId, dayAssignments, tripDays),
    isMobile,
    collectionsEnabled,
    form,
    mapsSearch: search.query,
    setMapsSearch: search.setQuery,
    mapsResults: search.results,
    isSearchingMaps: search.searching,
    newCategoryName: newCategory.name,
    setNewCategoryName: newCategory.setName,
    showNewCategory: newCategory.open,
    setShowNewCategory: newCategory.setOpen,
    isSaving,
    pendingFiles,
    emptySearch: search.emptySearch,
    setEmptySearch: search.setEmptySearch,
    detailsHours,
    setDetailsHours,
    fileRef,
    acSuggestions: search.suggestions,
    setAcSuggestions: search.setSuggestions,
    acSource: search.acSource,
    searchSource: search.searchSource,
    acHighlight: search.highlight,
    setAcHighlight: search.setHighlight,
    t,
    language: search.language,
    locale,
    refresh,
    timeFormat,
    googleAnswers: search.googleAnswers,
    placesEnrichEnabled,
    canUploadFiles,
    locationBias,
    fetchSuggestions: search.fetchSuggestions,
    sourceLabel: search.sourceLabel,
    handleChange,
    handleMapsSearch: search.runSearch,
    handleNearby,
    pin,
    nearbyList: search.nearbyList,
    distanceUnit,
    handleSelectMapsResult: search.pickPlace,
    handleSelectSuggestion: search.selectSuggestion,
    handleSearchKeyDown: search.handleKeyDown,
    handleCreateCategory: newCategory.submit,
    handleFileAdd: addFilesFromInput,
    handleRemoveFile: removeFile,
    handlePaste,
    pickImage,
    image,
    tagField,
    adoptDescription,
    hasTimeError,
    handleSubmit,
    duplicateWarning,
    pickedSource,
    detailsSelection,
    isBudgetEnabled,
    handleCreateExpense,
    handleEditExpense,
    handleRemoveExpense,
    serviceStop,
    serviceStopDuplicate,
    serviceStopLeg,
    setServiceStopLeg,
    handleStopKind,
    handleStopMinutes,
  };
}

/**
 * Detail column, form and saved places side by side, inside the scrolling body
 * rather than as it: a row that scrolled itself would stretch the side columns
 * to the visible height only, and they would end halfway down the form.
 */
/** The number of the day the edited visit is on, for the day note's tab; null when it is not known. */
function dayNumberOf(
  assignmentId: number | null,
  visits: Assignment[],
  days: { id: number; day_number?: number | null }[]
): number | null {
  if (!assignmentId) return null;
  const dayId = visits.find((visit) => visit.id === assignmentId)?.day_id;
  return days.find((day) => day.id === dayId)?.day_number ?? null;
}
