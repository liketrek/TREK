import { useEffect, useId, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { Bookmark, Globe, MapPin, MapPinOff } from 'lucide-react'
import { fs } from '../../../../components/shared/DialogShell'
import MSheet from '../../../components/MSheet'
import {
  DEFAULT_FORM,
  endsBeforeStart,
  mergeResult,
  parseCoordinatePair,
  placeEditForm,
  placeFormPayload,
  prefillForm,
  type PlaceFormData,
} from '../../../../components/Planner/PlaceFormModal.helpers'
import { usePlaceForm } from '../../../../components/Planner/usePlaceForm'
import { usePlaceTags } from '../../../../components/Planner/usePlaceTags'
import { addressWithoutCoordinates } from '../../../../components/Planner/placeCoordinates'
import { bookingDayLabel } from '../../../../components/Planner/transportDetailModel'
import { AMOUNT_FIELD_CLS, Eyebrow, FIELD_CLS, FormSheetBody, FormSheetDisclosure, FormSheetFooter, FormSheetHeader, FormSheetSection } from './PlSheetChrome'
import { useTripAddonEnabled } from '../../../../store/tripAddonsStore'
import type { BookingExpenseRequest } from '../../../../components/Planner/BookingCostsSection.types'
import PlPlaceSearch, { type PlSearchPick } from './PlPlaceSearch'
import PlCategoryPicker from './PlCategoryPicker'
import { PlTagPicker } from './PlTags'
import { PlPlaceTexts } from './PlPlaceTexts'
import { PlContactFields } from './PlContactFields'
import { weekFromPeriods } from '../../../../components/Planner/placeHours'
import type { PlaceOpeningHours } from '@trek/shared'
import PlTimeFields from './PlTimeFields'
import PlFileAttach from './PlFileAttach'
import { useAttachedPlaceFiles } from '../../../../components/Planner/usePlaceFileRemoval'
import MLinkedCosts from './MLinkedCosts'
import PlaceDetailsColumn from '../../../../components/Planner/PlaceDetailsColumn'
import { PlaceFormPicture, PlaceImageSection } from '../../../../components/Planner/PlaceFormMedia'
import { usePlaceImageField } from '../../../../components/Planner/usePlaceImageField'
import { useTranslation } from '../../../../i18n'
import { useAuthStore } from '../../../../store/authStore'
import { useSettingsStore } from '../../../../store/settingsStore'
import { useSharedImportStore } from '../../../../native/sharedFiles'
import type { Assignment, AssignmentsMap, Day, Place } from '../../../../types'
import type { TripPlanner } from '../MTripShell'
import { useLocationBias } from '../../../../hooks/useLocationBias'

export interface MPlaceEditSheetProps {
  planner: TripPlanner
  /** Opens the Costs editor for this place's linked expense (#1298). */
  onOpenExpense: (req: BookingExpenseRequest) => void
}

/**
 * The visit the editor was opened on, looked up in the planner's STORED list.
 *
 * Not planner.assignments: the phone filters booked nights (always) and service stops
 * (while the day lists hide them) out of that one, and the road trip stop sheet opens
 * this editor on exactly those visits. Looked up there the visit was not found, Start
 * prefilled from the pool place, and a plain save wrote that over the time the stop was
 * pinned to; the day note was dropped the same way. Every visit the plan tab shows is in
 * the stored list as well, so its entry points resolve exactly as they did.
 */
function findVisit(stored: AssignmentsMap, assignmentId: number | null): Assignment | null {
  if (!assignmentId) return null
  return Object.values(stored).flat().find(a => a.id === assignmentId) ?? null
}

/** The sheet's head tile: the place's picture, or a pin while it has none. */
function HeaderPicture({ src }: { src: string | null }) {
  return (
    <span className="grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-[13px] bg-[color:var(--m-ic)]">
      <PlaceFormPicture src={src}>
        <MapPin size={19} strokeWidth={1.8} aria-hidden />
      </PlaceFormPicture>
    </span>
  )
}

/**
 * Add/edit place sheet — the mobile counterpart of PlaceFormModal, driven by
 * the planner's own editor flags (showPlaceForm / editingPlace / prefillCoords /
 * editingAssignmentId) so every entry point (timeline edit, browser context
 * menu, map long-press, ?create=place) opens it unchanged. Saving goes through
 * planner.handleSavePlace, which owns the assignment-time split, pending-file
 * upload and undo.
 */
export default function MPlaceEditSheet({ planner, onOpenExpense }: MPlaceEditSheetProps) {
  const {
    t, toast, places, assignments, storedAssignments, canUploadFiles,
    showPlaceForm, setShowPlaceForm,
    editingPlace, setEditingPlace,
    prefillCoords, setPrefillCoords,
    editingAssignmentId, setEditingAssignmentId,
    placeFormDayId,
    handleSavePlace, setDeletePlaceId, confirmDeletePlace,
  } = planner

  // The fields, which of them the last picked search result wrote (see mergeResult), the
  // pending files and the details block follow the same rules as the desktop dialog.
  const {
    form, setForm, autoFilledRef, pendingFiles, addFiles, removeFile, handlePaste, isSaving, setIsSaving,
    duplicateWarning, detailsSelection, setDetailsSelection, openForm, handleChange, pickImage, adoptDescription,
    warnIfDuplicate, pendingImage, stageUpload, stageAttached, removeImage,
  } = usePlaceForm({ t, toast, canUploadFiles })
  const nameId = useId()
  const addressId = useId()
  const [resolvingPick, setResolvingPick] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  // The hours the details looked up, offered to the hours editor as on the desktop.
  const [detailsHours, setDetailsHours] = useState<PlaceOpeningHours | null>(null)
  const isBudgetEnabled = useTripAddonEnabled(planner.tripId, 'budget')
  // Set right before submit: the place has to exist before an expense can point
  // at it, exactly like MReservationSheet does it.
  const expenseIntentRef = useRef(false)
  const [deleteArmed, setDeleteArmed] = useState(false)
  // Open-time snapshot: closing clears the planner flags immediately, but the
  // sheet still shows through its exit animation — render off the snapshot so
  // the edit chrome doesn't flip to "add" while fading out.
  const [sheetPlace, setSheetPlace] = useState<Place | null>(null)
  const [sheetAssignmentId, setSheetAssignmentId] = useState<number | null>(null)
  const placeFiles = useAttachedPlaceFiles(sheetPlace?.id, sheetAssignmentId)
  const image = usePlaceImageField({
    open: showPlaceForm, place: sheetPlace, imageUrl: form.image_url, pendingImage, canUploadFiles,
    stageUpload, stageAttached, pickImage, removeImage,
  })
  const [sheetDayId, setSheetDayId] = useState<number | null>(null)
  const [selectedTripPlaceId, setSelectedTripPlaceId] = useState<number | null>(null)
  const tagField = usePlaceTags({ tripId: planner.tripId, place: sheetPlace, tags: form.tags, setForm, t, toast })

  const placesEnrichEnabled = useAuthStore(s => s.placesEnrichEnabled)
  // A map link shared to TREK for this trip (#2582): a new place starts from it.
  const sharedPlaceUrl = useSharedImportStore(s => (s.placeLink?.tripId === planner.tripId ? s.placeLink.url : null))
  const clearSharedPlace = useSharedImportStore(s => s.clearPlaceLink)
  const { language, locale } = useTranslation()
  const timeFormat = useSettingsStore(s => s.settings.time_format) || '24h'

  // Live rather than the open-time snapshot, so the note's dirty check compares against
  // the note as it stands when Save is tapped.
  const ctxAssignment = useMemo(
    () => (sheetPlace ? findVisit(storedAssignments, sheetAssignmentId) : null),
    [sheetPlace, storedAssignments, sheetAssignmentId],
  )

  // The overlap warning keeps to what the day lists show: on the plan tab a clash with a
  // pump or a booked night the list does not draw would name a stop nobody can see there.
  // The visit under edit joins when the lists hide it, because the warning reads the day
  // to compare against off that very row.
  const dayAssignments = useMemo(() => {
    if (!sheetPlace) return []
    const listed = Object.values(assignments).flat()
    return ctxAssignment && !listed.some(a => a.id === ctxAssignment.id) ? [...listed, ctxAssignment] : listed
  }, [sheetPlace, assignments, ctxAssignment])

  // Prefill on open — same source order as the desktop form: editing place
  // (times off the in-context assignment), map/POI prefill coords, blank. The
  // details block follows the same order, so it never keeps showing the previous
  // sheet's place.
  useEffect(() => {
    if (!showPlaceForm) return
    setSheetPlace(editingPlace)
    setSheetAssignmentId(editingAssignmentId)
    setSheetDayId(placeFormDayId)
    setSelectedTripPlaceId(null)
    let next: PlaceFormData
    if (editingPlace) next = placeEditForm(editingPlace, findVisit(storedAssignments, editingAssignmentId))
    else if (prefillCoords) next = prefillForm(prefillCoords)
    else next = DEFAULT_FORM
    openForm(next, editingPlace, prefillCoords)
    setDetailsOpen(Boolean(editingPlace || prefillCoords))
    setDetailsHours(null)
    setDeleteArmed(false)
    // storedAssignments is a fresh map each load, so it is read at open time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPlaceForm, editingPlace, prefillCoords, editingAssignmentId, placeFormDayId])

  // The area being planned, as a hint for search and autocomplete. Same helper
  // as the desktop dialog: the day currently open first, the whole trip only
  // while it still fits inside one region.
  const { box: locationBias } = useLocationBias()

  // Same fix as the desktop dialog, same helper. `?? prev.X` cannot tell a
  // value the user typed from one the previous pick wrote, so searching an
  // airport and then a station left the airport's website in the field.
  const applyPick = (pick: PlSearchPick) => {
    setForm(prev => mergeResult(prev, pick as unknown as Record<string, unknown>, autoFilledRef.current))
    // The details block hangs off the same pick, like the desktop column. A
    // pick without usable coordinates leaves the previous selection alone.
    const lat = Number.parseFloat(pick.lat ?? '')
    const lng = Number.parseFloat(pick.lng ?? '')
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setDetailsSelection({
        placeId: pick.google_place_id || pick.amap_poi_id || pick.osm_id || undefined,
        lat,
        lng,
        name: pick.name || '',
        // Hand the record along: the server needs the same record for the
        // enrichment call, and looking it up again costs a provider round trip.
        details: pick.details,
      })
    }
  }

  const handleClose = () => {
    setShowPlaceForm(false)
    setEditingPlace(null)
    setEditingAssignmentId(null)
    setPrefillCoords(null)
    planner.setPlaceFormDayId(null)
    if (deleteArmed) setDeletePlaceId(null)
  }

  const handleCoordPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pair = parseCoordinatePair(e.clipboardData.getData('text'))
    if (pair) {
      e.preventDefault()
      // Through handleChange, as on the desktop: a pasted position is the user's,
      // so the next search pick must not clear it.
      handleChange('lat', pair[0])
      handleChange('lng', pair[1])
    }
  }

  const targetDayId = ctxAssignment?.day_id ?? sheetDayId
  const dayIndex = planner.days.findIndex(day => day.id === targetDayId)
  const day = planner.days[dayIndex]
  const dayNumber = day ? day.day_number || dayIndex + 1 : null
  const dayLabel = day && placeAssignmentDayLabel(day, dayNumber ?? 1, t, locale)
  const canUseTripPlaces = !sheetPlace && !prefillCoords && day && planner.can('day_edit', planner.trip)
  const availableTripPlaces = useMemo(() => {
    if (!canUseTripPlaces) return []
    const assigned = new Set((storedAssignments[String(targetDayId)] ?? []).map(assignment => assignment.place_id))
    return places.filter(place => !assigned.has(place.id))
  }, [canUseTripPlaces, places, storedAssignments, targetDayId])
  const selectedTripPlace = places.find(place => place.id === selectedTripPlaceId)
  const canAssignSelected = availableTripPlaces.some(place => place.id === selectedTripPlaceId)
  const changeTripPlaceButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selectedTripPlaceId != null) changeTripPlaceButton.current?.focus({ preventScroll: true })
  }, [selectedTripPlaceId])

  // End before start blocks the save — tied to the values, not to which entry
  // point opened the sheet.
  const hasTimeError = endsBeforeStart(form.place_time, form.end_time)

  const assignExistingPlace = async (placeId: number, dayId: number) => {
    if (!canAssignSelected) return
    setIsSaving(true)
    try {
      if (await planner.handleAssignToDay(placeId, dayId) !== false) handleClose()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('places.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleSubmit = async () => {
    if (isSaving || resolvingPick) return
    if (selectedTripPlace && day) return assignExistingPlace(selectedTripPlace.id, day.id)

    if (!form.name.trim()) {
      toast.error(t('places.nameRequired'))
      return
    }
    // #1152: first save of a new place warns on likely duplicates; a second
    // tap with the warning showing is the explicit "add anyway".
    if (!sheetPlace && !duplicateWarning && warnIfDuplicate(places)) return
    const withExpense = expenseIntentRef.current
    expenseIntentRef.current = false
    setIsSaving(true)
    try {
      const saved = await handleSavePlace(placeFormPayload(form, pendingFiles, ctxAssignment, undefined, pendingImage))
      const savedId = saved?.id ?? sheetPlace?.id ?? null
      if (withExpense && savedId) {
        onOpenExpense({ prefill: { placeId: savedId, name: form.name.trim(), category: 'activities' } })
      }
      handleClose()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('places.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!sheetPlace) return
    if (!deleteArmed) {
      // Two-tap confirm: arming also stages the id the planner's confirm reads.
      setDeletePlaceId(sheetPlace.id)
      setDeleteArmed(true)
      toast.warning(planner.isTourPlace(sheetPlace.id)
        ? t('tours.delete.confirmBody')
        : t('mobileTrip.tapAgainToDelete'))
      return
    }
    await confirmDeletePlace()
    handleClose()
  }

  const submitLabel = isSaving
    ? t('common.saving')
    : sheetPlace
      ? t('common.save')
      : duplicateWarning && !selectedTripPlace
        ? t('places.addAnyway')
        : t('common.add')

  return (
    <MSheet
      open={showPlaceForm}
      onClose={handleClose}
      form
      ariaLabel={sheetPlace ? t('places.editPlace') : t('collections.addPlace')}
      discardGuard={showPlaceForm ? { form, files: pendingFiles.length } : undefined}
    >
      <FormSheetHeader
        leading={<HeaderPicture src={image.preview} />}
        title={sheetPlace ? t('places.editPlace') : t('collections.addPlace')}
        subtitle={dayLabel}
        onClose={handleClose}
        closeLabel={t('common.close')}
      />

      <FormSheetBody onPaste={handlePaste}>
        <div hidden={Boolean(selectedTripPlace)}>
          <PlPlaceSearch
            planner={planner}
            locationBias={locationBias}
            onPick={applyPick}
            onSuggestionName={name => setForm(prev => ({ ...prev, name }))}
            onResolvingChange={setResolvingPick}
            initialQuery={!sheetPlace && sharedPlaceUrl ? sharedPlaceUrl : undefined}
            onInitialQueryRun={clearSharedPlace}
            tripPlaces={canUseTripPlaces ? {
              options: availableTripPlaces,
              onSelect: setSelectedTripPlaceId,
              disabled: resolvingPick || isSaving,
            } : undefined}
          />
        </div>
        {selectedTripPlace && (
          <div className="flex items-center gap-3 rounded-[16px] border border-m-rowbr bg-m-sheetop px-3 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-m-ic text-m-muted">
              <Bookmark size={16} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div dir="auto" className="line-clamp-2 text-body font-semibold">{selectedTripPlace.name}</div>
              {selectedTripPlace.address && <div dir="auto" className="line-clamp-2 text-caption text-m-muted">{selectedTripPlace.address}</div>}
            </div>
            <button ref={changeTripPlaceButton} type="button" className="min-h-11 shrink-0 rounded-full px-2 text-caption font-semibold text-m-muted" onClick={() => setSelectedTripPlaceId(null)} disabled={isSaving}>
              {t('common.change')}
            </button>
          </div>
        )}

        <div hidden={Boolean(selectedTripPlace)}>
        <FormSheetSection className="mt-3">
          <PlaceIdentityFields planner={planner} form={form} onChange={handleChange}
            nameId={nameId} addressId={addressId} resolvingPick={resolvingPick} />

          {/* Times live per day-assignment, only editable when one is in context (#2163). */}
          {sheetPlace && sheetAssignmentId && (
            <PlTimeFields
              planner={planner}
              startTime={form.place_time}
              endTime={form.end_time}
              onChange={handleChange}
              assignmentId={sheetAssignmentId}
              dayAssignments={dayAssignments}
              hasTimeError={hasTimeError}
            />
          )}

          {(canUploadFiles || placeFiles.attached.length > 0) && (
            <PlFileAttach
              planner={planner} canAttach={!!canUploadFiles} {...placeFiles}
              files={pendingFiles} onAdd={addFiles} onRemove={removeFile}
            />
          )}
        </FormSheetSection>

        <FormSheetDisclosure label={t('roadtrip.stop.moreDetails')} open={detailsOpen} onOpenChange={setDetailsOpen}>
          <PlTagPicker tags={tagField} t={t} />
          {/* Description, notes and the note for this visit, one at a time; the day's
              tab follows the times and is only there with a visit in context. */}
          <PlPlaceTexts
            description={form.description}
            notes={form.notes}
            dayNotes={sheetPlace && sheetAssignmentId ? (form.assignment_notes ?? '') : null}
            dayNumber={dayNumber}
            onChange={(field, value) => handleChange(field, value)}
            t={t}
          />

          <PlaceContactAndCoordinates form={form} onChange={handleChange} onCoordinatePaste={handleCoordPaste}
            detailsHours={detailsHours} t={t} locale={locale} />

          <div className="mt-3">
            {placesEnrichEnabled ? (
              <PlaceDetailsColumn
                selection={detailsSelection}
                selectedImageUrl={form.image_url}
                onPickImage={pickImage}
                image={image}
                onAdoptDescription={adoptDescription}
                onHours={hours => setDetailsHours(weekFromPeriods(hours.periods))}
                hasDescription={!!form.description.trim()}
                language={language}
                timeFormat={timeFormat}
                locale={locale}
                fluid
                variant="mobile"
                t={t}
              />
            ) : (
              <PlaceImageSection image={image} onPickUrl={pickImage} mobile t={t} />
            )}
          </div>

          {/* COSTS — same block, same flow as the booking sheet (#1298) */}
          {isBudgetEnabled && (
            <MLinkedCosts
              placeId={sheetPlace?.id}
              hintKey="places.createExpenseHint"
              createDisabled={!form.name.trim() || isSaving}
              onCreate={() => { expenseIntentRef.current = true; void handleSubmit() }}
              onEdit={item => onOpenExpense({ editItem: item })}
            />
          )}
        </FormSheetDisclosure>
        </div>
      </FormSheetBody>

      <FormSheetFooter
        onDelete={sheetPlace ? handleDelete : undefined}
        deleteLabel={deleteArmed && sheetPlace && planner.isTourPlace(sheetPlace.id)
          ? t('tours.delete.confirmAction')
          : t('common.delete')}
        deleteArmed={deleteArmed}
        onCancel={handleClose}
        cancelLabel={t('common.cancel')}
        onSubmit={handleSubmit}
        submitLabel={submitLabel}
        submitDisabled={isSaving || resolvingPick || (selectedTripPlace ? !canAssignSelected : hasTimeError)}
      />
    </MSheet>
  )
}

function placeAssignmentDayLabel(day: Day, dayNumber: number, t: TripPlanner['t'], locale: string) {
  return [
    day.title || t('planner.dayN', { n: dayNumber }),
    day.date ? bookingDayLabel(day.date.slice(0, 10), locale) : null,
  ].filter(Boolean).join(' · ')
}

type ChangePlaceField = ReturnType<typeof usePlaceForm>['handleChange']

function PlaceIdentityFields({ planner, form, onChange, nameId, addressId, resolvingPick }: {
  planner: TripPlanner
  form: PlaceFormData
  onChange: ChangePlaceField
  nameId: string
  addressId: string
  resolvingPick: boolean
}) {
  const { t } = planner
  return (
    <>
      <Eyebrow className="mb-1.5"><label htmlFor={nameId}>{t('places.formName')} *</label></Eyebrow>
      <input
        type="text"
        id={nameId}
        aria-required="true"
        value={form.name}
        onChange={e => onChange('name', e.target.value)}
        placeholder={t('places.formNamePlaceholder')}
        className={`${FIELD_CLS} ${resolvingPick ? 'opacity-60' : ''}`}
      />

      <Eyebrow className="mb-[5px] mt-3 uppercase"><label htmlFor={addressId}>{t('places.formAddress')}</label></Eyebrow>
      <input
        type="text"
        id={addressId}
        value={form.address}
        onChange={e => onChange('address', e.target.value)}
        placeholder={t('places.formAddressPlaceholder')}
        className={FIELD_CLS}
      />
      {/* An address typed without coordinates puts nothing on the map (#2837). */}
      {addressWithoutCoordinates(form) && (
        <p className="mt-1.5 flex items-start gap-1.5 text-caption text-m-muted">
          <MapPinOff size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-[color:var(--m-st-pending)]" />
          {t('places.noCoordinatesFormHint')}
        </p>
      )}

      <Eyebrow className="mb-[5px] mt-3 uppercase">{t('places.formCategory')}</Eyebrow>
      <PlCategoryPicker planner={planner} value={form.category_id} onChange={id => onChange('category_id', id)} />
    </>
  )
}

function PlaceContactAndCoordinates({ form, onChange, onCoordinatePaste, detailsHours, t, locale }: {
  form: PlaceFormData
  onChange: ChangePlaceField
  onCoordinatePaste: (event: ClipboardEvent<HTMLInputElement>) => void
  detailsHours: PlaceOpeningHours | null
  t: TripPlanner['t']
  locale: string
}) {
  return (
    <>
      <Eyebrow className="mb-[5px] mt-3 uppercase">{t('places.formWebsite')}</Eyebrow>
      <label className={AMOUNT_FIELD_CLS}>
        <Globe size={14} strokeWidth={2} aria-hidden="true" className="flex-none text-m-faint" />
        <input
          type="url"
          dir="ltr"
          value={form.website}
          onChange={e => onChange('website', e.target.value)}
          placeholder="https://"
          aria-label={t('places.formWebsite')}
          className="min-w-0 flex-1 bg-transparent font-[inherit] font-medium text-m-ink outline-none placeholder:text-m-faint"
          style={fs(13.5, 'body')}
        />
      </label>

      <PlContactFields
        phone={form.phone ?? ''}
        email={form.email ?? ''}
        openingHours={form.opening_hours ?? ''}
        suggestedHours={detailsHours}
        onChange={(field, value, origin) => onChange(field, value, origin)}
        locale={locale}
        t={t}
      />

      <div className="mt-2 flex gap-2">
        <input
          type="text"
          inputMode="decimal"
          value={form.lat}
          onChange={e => onChange('lat', e.target.value.replace(/[^0-9.-]/g, ''))}
          onPaste={onCoordinatePaste}
          aria-label={t('places.formLatLabel')}
          placeholder={t('places.formLatLabel')}
          className={`${FIELD_CLS} flex-1 tabular-nums`}
        />
        <input
          type="text"
          inputMode="decimal"
          value={form.lng}
          onChange={e => onChange('lng', e.target.value.replace(/[^0-9.-]/g, ''))}
          aria-label={t('places.formLngLabel')}
          placeholder={t('places.formLngLabel')}
          className={`${FIELD_CLS} flex-1 tabular-nums`}
        />
      </div>
    </>
  )
}
