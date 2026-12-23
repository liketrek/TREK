import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import DawarichIcon from '../../../../components/shared/DawarichIcon'
import {
  ArrowLeftRight, ArrowRight, Bookmark, ChevronDown, ChevronRight, ExternalLink, FileText, Map as MapIcon, MapPinOff, MoreHorizontal, Navigation, Paperclip,
  Pencil, Phone, Plus, Route, RouteOff, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MContextMenu from '../../../components/MContextMenu'
import MIconBtn from '../../../components/MIconBtn'
import type { MTripSheetsProps } from '../MTripShell'
import { useTranslation, translateApiError } from '../../../../i18n'
import { useAddonStore } from '../../../../store/addonStore'
import { useSaveToCollectionStore } from '../../../../store/saveToCollectionStore'
import { placeToSaveTarget } from '../../../../components/Collections/saveTarget'
import { useAssistantAsk } from '../../../../components/Assistant/useAssistantAsk'
import {
  participantsWith, participantsWithout, placeActions, splitParticipants, usePlaceFileUpload,
} from '../../../../components/Planner/usePlaceActions'
import { getCategoryIcon } from '../../../../components/shared/categoryIcons'
import PlaceRating from '../../../../components/shared/StarRating'
import MarkdownText from '../../../../components/shared/MarkdownText'
import TrackColorPicker from '../../../../components/shared/TrackColorPicker'
import { resolveTrackColor, inheritedTrackColor } from '../../../../components/Map/trackColors'
import { avatarSrc } from '../../../../utils/avatarSrc'
import { safeHttpUrl } from '../../../../utils/safeUrl'
import { openFile } from '../../../../utils/fileDownload'
import { MTripPlaceVisits } from '../../collections/MVisitsSection'
import { filesForPlace } from '../../../../utils/placeFiles'
import { usePlaceFileRemoval } from '../../../../components/Planner/usePlaceFileRemoval'
import MRemoveFileButton from './MRemoveFileButton'
import { navigationTargetLabel, getNavigationTargets, openNavigationTarget } from '../../../../components/Planner/placeNavigation'
import { addressWithoutCoordinates } from '../../../../components/Planner/placeCoordinates'
import { NavigationMenu } from '../../../../components/shared/NavigationMenu'
import { getPlaceBookings, timedSlot } from '../../../../utils/dayMerge'
import type { Assignment, Day, Reservation, TripMember } from '../../../../types'
import PlacePhotoGallery from '../../../../components/Planner/PlacePhotoGallery'
import { displayTime, DETAIL_SECTION_TITLE } from './MTripSheetUi'
import { FormSheetBody } from './PlSheetChrome'
import { PlTagChips } from './PlTags'
import { ITINERARY_TIME_CHIP } from '../MItineraryBookingCard'
import { useSettingsStore } from '../../../../store/settingsStore'

const SECTION_TITLE = `mb-2 ${DETAIL_SECTION_TITLE}`
const DETAIL_GROUP = 'rounded-[14px] bg-m-ic'

/**
 * Place inspector sheet (glass card), opened by the current place selection —
 * timeline taps, map markers and the browse "View details" action all funnel
 * through planner.handlePlaceClick/handleMarkerClick. Shows photo + category,
 * contact/description/notes, day assignments, per-assignment participants and
 * attached files, plus the inspector action row.
 */
export default function MPlaceSheet({ planner, shell }: MTripSheetsProps) {
  const { t, language, locale } = useTranslation()
  const timeFormat = useSettingsStore(state => state.settings.time_format) || '24h'
  const place = planner.selectedPlace ?? null
  // Match the desktop inspector gate: while the Tours facet is loading, wait
  // before choosing a surface; once identified as a tour, its purpose-built
  // dialog is the only detail surface that should open.
  const open = !!place && (!planner.toursEnabled || planner.tourDataReady) && !planner.selectedTour

  const canEditPlaces = planner.can('place_edit', planner.trip)
  const canEditDays = planner.can('day_edit', planner.trip)
  const isTourPlace = place != null && planner.isTourPlace(place.id)
  const canManagePlace = canEditPlaces && !isTourPlace
  const canUploadPlaceFiles = planner.canUploadFiles && !isTourPlace
  const collectionsEnabled = useAddonStore(s => s.isEnabled('collections'))
  const openSavePicker = useSaveToCollectionStore(s => s.open)
  const assistant = useAssistantAsk(planner.tripId)

  const actions = placeActions({ tripId: planner.tripId, tripActions: planner.tripActions, toast: planner.toast, t })
  const {
    uploading, filesExpanded, setFilesExpanded, fileInputRef, handleUpload,
  } = usePlaceFileUpload(place && !isTourPlace ? place.id : null, fd => planner.tripActions.addFile(planner.tripId, fd), planner.toast)
  const [dayPickerOpen, setDayPickerOpen] = useState(false)
  // A day of this place picked to move from (#2583): the day list then moves it there instead of adding it.
  // Only the ids are kept, so a stop a collaborator moved or removed meanwhile is read as it is now.
  const [movingIds, setMovingIds] = useState<{ placeId: number; assignmentId: number } | null>(null)
  const [participantPickerOpen, setParticipantPickerOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const navBtnRef = useRef<HTMLButtonElement>(null)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [morePlaceId, setMorePlaceId] = useState<number | null>(null)
  const moreOpen = open && morePlaceId === place?.id

  const close = () => {
    planner.setSelectedPlaceId(null)
    setFilesExpanded(false)
    setDayPickerOpen(false)
    setMovingIds(null)
    setParticipantPickerOpen(false)
    setColorPickerOpen(false)
    setNavOpen(false)
    setMorePlaceId(null)
  }

  const category = place?.category
    ?? planner.categories.find(c => c.id === place?.category_id)
    ?? null
  const CatIcon = getCategoryIcon(category?.icon)

  // Every day this place is assigned to (the audit's day-assignment gap).
  const placeAssignments = useMemo(() => {
    if (!place) return [] as { day: Day; assignment: Assignment }[]
    const rows: { day: Day; assignment: Assignment }[] = []
    for (const day of planner.days) {
      for (const a of planner.assignments[String(day.id)] || []) {
        if (a.place?.id === place.id) rows.push({ day, assignment: a })
      }
    }
    return rows
  }, [place, planner.days, planner.assignments])

  const moving = movingIds && movingIds.placeId === place?.id
    ? placeAssignments.find(r => r.assignment.id === movingIds.assignmentId) ?? null
    : null
  if (movingIds && !moving) setMovingIds(null)

  const unassignedDays = planner.days.filter(d => !placeAssignments.some(r => r.day.id === d.id))
  const dayLabel = (d: Day) => d.title || t('planner.dayN', { n: (d.day_number ?? planner.days.indexOf(d) + 1) || '?' })
  // Lands where its time belongs on the new day, as a move on the desktop does;
  // without a time it goes to the end.
  const moveToDay = ({ assignment, day }: { assignment: Assignment; day: Day }, toDayId: number) => {
    const slot = timedSlot(planner.storedAssignments[String(toDayId)] || [], planner.tripAccommodations, assignment.place?.place_time) ?? undefined
    planner.handleMoveToDay(assignment.id, day.id, toDayId, slot)
      .catch((err: unknown) => planner.toast.error(err instanceof Error ? err.message : t('common.unknownError')))
  }

  // An explicit visit (timeline tap) wins over the first match on the selected
  // day. A stale selection for a different place must never supply its details.
  const dayAssignments = planner.assignments[String(planner.selectedDayId)] ?? []
  const matchingVisits = place ? dayAssignments.filter(assignment => (assignment.place_id ?? assignment.place?.id) === place.id) : []
  const assignmentInDay = matchingVisits.find(assignment => assignment.id === planner.selectedAssignmentId) ?? matchingVisits[0]
  const visitDay = planner.days.find(day => day.id === assignmentInDay?.day_id)
  const visitStart = displayTime(assignmentInDay?.assignment_time ?? assignmentInDay?.place?.place_time, locale, timeFormat)
  const visitEnd = displayTime(assignmentInDay?.assignment_end_time ?? assignmentInDay?.place?.end_time, locale, timeFormat)
  const visitNote = assignmentInDay?.notes?.trim()
  // The bookings attached to that assignment. The desktop inspector shows this
  // strip; the phone sheet never did, so a booking reached from a map marker was
  // just as unreachable here, only invisibly so (#2012). All of them, because a
  // stop can carry a parking pass next to its tickets (#2201). A hotel also lists
  // the stay booked for it, the way back to its booking (#2363).
  const linkedReservations = getPlaceBookings(planner.reservations, assignmentInDay?.id, place?.id)
  // A ferry or a flight has its own form — the reservation modal cannot hold one.
  // Resolved up front so a user without the matching right gets no button at all,
  // rather than one that does nothing (#2012).
  const canOpenRes = (res: Reservation) => planner.can(
    planner.TRANSPORT_TYPES.has(res.type) ? 'day_edit' : 'reservation_edit',
    planner.trip,
  )
  const openRes = (res: Reservation) => {
    if (!canOpenRes(res)) return
    // This sheet hangs off the place selection, not the sheet stack, so its own
    // close() is what dismisses it; the booking's detail sheet then opens alone,
    // with its pencil for editing, as on the desktop.
    close()
    shell.openSheet('transport', { reservationId: res.id })
  }

  const participants = assignmentInDay?.participants || []
  const participantIds = participants.map(p => p.user_id)
  const allJoined = participants.length === 0
  const members = planner.tripMembers as TripMember[]
  const { activeMembers, availableMembers } = splitParticipants(members, participantIds, allJoined)

  const setParticipants = async (userIds: number[]) => {
    if (!assignmentInDay || !planner.selectedDayId) return
    await actions.setParticipants(assignmentInDay.id, planner.selectedDayId, userIds)
  }

  const removeParticipant = (userId: number) => {
    void setParticipants(participantsWithout(members, participantIds, allJoined, userId))
  }

  const addParticipant = (userId: number) => {
    void setParticipants(participantsWith(members, participantIds, userId))
    setParticipantPickerOpen(false)
  }

  // Its own files plus the ones on the bookings that hang on it (#2217).
  const stopIds = assignmentInDay ? [assignmentInDay.id] : []
  const placeFiles = filesForPlace(planner.files, place?.id, planner.reservations, stopIds)
  const removalOf = usePlaceFileRemoval(isTourPlace ? null : place?.id, stopIds)

  const handleTrackColor = async (color: string | null) => {
    if (!place || isTourPlace) return
    try {
      await planner.tripActions.updatePlace(planner.tripId, place.id, { route_color: color })
    } catch (err: unknown) {
      planner.toast.error(translateApiError(t, err, 'common.unknownError'))
    }
  }

  const saveToCollection = () => {
    if (!place) return
    openSavePicker(placeToSaveTarget(place))
  }

  // Collaborative rating (#1435): every trip member casts their own star vote.
  const handleRate = async (rating: number | null) => {
    if (!place) return
    await actions.ratePlace(place.id, rating)
  }

  const showOnMap = () => {
    close()
    if (shell.trTab !== 'plan') shell.setTrTab('plan')
    if (shell.view !== 'map') shell.toggleView()
    planner.setFitKey(k => k + 1)
  }

  // One app installed-and-offered means no picker: the tap opens it, which is
  // what this button has always done. The sheet only appears when there is an
  // actual choice to make.
  const navTargets = getNavigationTargets(place)
  const openDirections = () => {
    if (navTargets.length === 1) openNavigationTarget(navTargets[0])
    else if (navTargets.length > 1) setNavOpen(true)
  }
  const website = safeHttpUrl(place?.website)
  const moreActions = place ? [
    ...(assistant.available ? [{
      key: 'ask', label: t('assistant.context.ask'), icon: <Sparkles size={16} />,
      onClick: () => { close(); assistant.askAbout(place.id) },
    }] : []),
    ...(collectionsEnabled && !isTourPlace ? [{
      key: 'collection', label: t('inspector.saveToCollection'), icon: <Bookmark size={16} />, onClick: saveToCollection,
    }] : []),
    ...(website ? [{
      key: 'website', label: t('inspector.website'), icon: <ExternalLink size={16} />,
      onClick: () => window.open(website, '_blank', 'noopener,noreferrer'),
    }] : []),
    ...(canManagePlace ? [{
      key: 'delete', label: t('common.delete'), icon: <Trash2 size={16} />,
      onClick: () => { planner.handleDeletePlace(place.id); close() },
    }] : []),
  ] : []

  return (
    <>
    <MSheet open={open} onClose={close} variant="card" form covered={moreOpen} ariaLabel={place?.name}>
      {place && (
        <>
          <div className="m-fs-head flex-none px-[18px] pb-2 pt-4">
            <div className="flex items-start gap-3">
              {/* The picture opens the place's photos; it is changed in the editor.
                  It stands on the same leading edge as the cards below. */}
              <div className="flex-none">
                <PlacePhotoGallery place={place} language={language} label={t('places.openPhotos')} className="rounded-[16px]">
                  {place.image_url ? (
                    <div
                      className="size-11 rounded-[13px] border-[1.5px] border-[color:var(--m-avbr)] bg-cover bg-center"
                      style={{ backgroundImage: `url('${place.image_url}')` }}
                    />
                  ) : (
                    <div className="flex size-11 items-center justify-center rounded-[13px] border-[1.5px] border-[color:var(--m-avbr)] bg-[color:var(--m-ic)]">
                      <CatIcon size={20} strokeWidth={1.8} className="text-m-muted" />
                    </div>
                  )}
                </PlacePhotoGallery>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-1.5">
                  {/* The sheet is where a place is read in full, so its name wraps
                      onto as many lines as it needs, as on the desktop (#3140). */}
                  <h2 dir="auto" className="min-w-0 break-words text-subtitle font-bold leading-tight [overflow-wrap:anywhere]">{place.name}</h2>
                  {/* Accepted out of the traveller's own recordings — the same
                      mark the desktop inspector carries. */}
                  {place.source === 'dawarich' && (
                    <span className="mt-[3px] flex-none overflow-hidden rounded-[5px]">
                      <DawarichIcon size={15} />
                    </span>
                  )}
                </div>
                {/* A tap on the address opens directions, as the navigation button does:
                    on the road the address is what the eye lands on. */}
                {place.address && (
                  <div
                    className={`mt-px text-caption leading-snug text-m-muted${navTargets.length > 0 ? ' cursor-pointer underline decoration-dotted underline-offset-2' : ''}`}
                    {...(navTargets.length > 0
                      ? {
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': `${navTargets.length === 1 ? navigationTargetLabel(navTargets[0], t) : t('inspector.navigation')}: ${place.address}`,
                          onClick: openDirections,
                          onKeyDown: (e: KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              openDirections()
                            }
                          },
                        }
                      : {})}
                  >
                    <bdi>{place.address}</bdi>
                  </div>
                )}
                {/* A typed address that never got coordinates: no marker, and the sheet says why (#2837). */}
                {addressWithoutCoordinates(place) && (
                  <div className="mt-[3px] flex items-center gap-1 text-caption font-semibold text-[color:var(--m-st-pending)]">
                    <MapPinOff size={12} strokeWidth={2.2} aria-hidden="true" className="flex-none" />
                    {t('places.noCoordinates')}
                  </div>
                )}
                {/* The category under the name and address, as wide as its name:
                    squeezed under the photo it was cut to "Shoppi…". */}
                {category && (
                  <span className="mt-[6px] inline-flex max-w-full items-center gap-1 rounded-full border border-[color:var(--m-faint)] px-2 py-[2px] font-geist text-[0.625rem] font-semibold text-m-muted">
                    <CatIcon size={10} strokeWidth={2} className="flex-none" />
                    <span dir="auto" className="truncate">{category.name}</span>
                  </span>
                )}
                <PlTagChips tags={place.tags} />
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {canManagePlace && (
                  <MIconBtn variant="neutral" size={34} ariaLabel={t('common.edit')} onClick={() => { planner.openPlaceEditor(place, assignmentInDay?.id ?? null); close() }}>
                    <Pencil size={15} strokeWidth={2} aria-hidden />
                  </MIconBtn>
                )}
                <MIconBtn variant="neutral" size={34} onClick={close} ariaLabel={t('common.close')}>
                  <X size={15} strokeWidth={2.2} aria-hidden />
                </MIconBtn>
              </div>
            </div>
          </div>

          <FormSheetBody>
            {visitDay && (visitStart || visitEnd || visitNote) && (
              <section aria-label={dayLabel(visitDay)} className={`${DETAIL_GROUP} mt-1 px-3 py-2.5`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <h3 className={`min-w-0 break-words ${DETAIL_SECTION_TITLE}`}>{dayLabel(visitDay)}</h3>
                  {(visitStart || visitEnd) && (
                    <span className={`${ITINERARY_TIME_CHIP} inline-flex items-center gap-1 tabular-nums text-m-ink`}>
                      {visitStart && <VisitClock label={t('places.startTime')} value={visitStart} />}
                      {visitStart && visitEnd && <ArrowRight size={12} className="text-m-muted rtl:rotate-180" aria-hidden />}
                      {visitEnd && <VisitClock label={t('places.endTime')} value={visitEnd} />}
                    </span>
                  )}
                </div>
                {visitNote && (
                  <div className="mt-1.5">
                    <span className="sr-only">{t('places.assignmentNotes')}</span>
                    <MarkdownText className="break-words text-caption leading-snug text-m-muted">{visitNote}</MarkdownText>
                  </div>
                )}
              </section>
            )}
            {/* ── Day assignments ── */}
            {(placeAssignments.length > 0 || (canEditDays && unassignedDays.length > 0)) && (
              <section className="mt-4">
                <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
                  <h3 className={DETAIL_SECTION_TITLE}>{t('mobileTrip.assignedDays')}</h3>
                  {placeAssignments.length > 0 && canEditDays && unassignedDays.length > 0 && (
                    <MIconBtn
                      variant="neutral"
                      size={34}
                      onClick={() => { setMovingIds(null); setDayPickerOpen(v => !v) }}
                      ariaLabel={t('inspector.addToDay')}
                      ariaExpanded={dayPickerOpen}
                    >
                      <Plus size={16} strokeWidth={2} aria-hidden />
                    </MIconBtn>
                  )}
                </div>
                <div className={`${DETAIL_GROUP} divide-y divide-m-rowbr`}>
                  {placeAssignments.map(({ day, assignment }) => (
                    <div
                      key={assignment.id}
                      className="flex min-h-12 items-center gap-1 ps-3 pe-1.5 text-control font-semibold"
                    >
                      {canEditDays && unassignedDays.length > 0 ? (
                        // The day itself moves the stop to another one, keeping its time
                        // and notes, where removing and adding it again would lose them.
                        <button
                          type="button"
                          onClick={() => { setDayPickerOpen(false); setMovingIds(moving?.assignment.id === assignment.id ? null : { placeId: place.id, assignmentId: assignment.id }) }}
                          aria-label={t('mobileTrip.moveToDay')}
                          aria-expanded={moving?.assignment.id === assignment.id}
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start"
                        >
                          <span className="min-w-0 truncate">{dayLabel(day)}</span>
                          <ArrowLeftRight size={14} strokeWidth={2} aria-hidden className="shrink-0 text-m-muted" />
                        </button>
                      ) : <span className="min-w-0 flex-1 truncate">{dayLabel(day)}</span>}
                      {canEditDays && !isTourPlace && place.lat != null && place.lng != null && (
                        // In or out of that day's route (#2532); the icon says which it is.
                        <button
                          type="button"
                          onClick={() => { planner.tripActions.setAssignmentRouteExcluded(planner.tripId, day.id, assignment.id, !assignment.route_excluded).catch((err: unknown) => planner.toast.error(err instanceof Error ? err.message : t('common.unknownError'))) }}
                          aria-label={assignment.route_excluded ? t('dayplan.includeInRoute') : t('dayplan.excludeFromRoute')}
                          aria-pressed={!!assignment.route_excluded}
                          className={`m-round-control grid size-10 shrink-0 place-items-center rounded-full ${assignment.route_excluded ? 'bg-m-act text-m-actfg' : 'text-m-muted active:bg-m-ic'}`}
                        >
                          <RouteOff size={15} strokeWidth={2} aria-hidden />
                        </button>
                      )}
                      {canEditDays && (
                        <button
                          type="button"
                          onClick={() => planner.handleRemoveAssignment(day.id, assignment.id)}
                          aria-label={t('inspector.removeFromDay')}
                          className="m-round-control grid size-10 shrink-0 place-items-center rounded-full text-m-muted active:bg-m-ic"
                        >
                          <X size={15} strokeWidth={2} aria-hidden />
                        </button>
                      )}
                    </div>
                  ))}
                  {placeAssignments.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setDayPickerOpen(v => !v)}
                      aria-expanded={dayPickerOpen}
                      className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-start text-control font-semibold"
                    >
                      <Plus size={16} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
                      {t('inspector.addToDay')}
                    </button>
                  )}
                </div>
                {(dayPickerOpen || moving) && (
                  <div className="mt-[6px] max-h-[180px] overflow-y-auto rounded-[14px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheetop)] p-[6px]">
                    {moving && <p className="px-[10px] pb-1 pt-[6px] text-caption font-medium text-m-muted">{t('mobileTrip.moveToDay')}</p>}
                    {unassignedDays.map(d => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          if (moving) moveToDay(moving, d.id)
                          else planner.handleAssignToDay(place.id, d.id)
                          setDayPickerOpen(false)
                          setMovingIds(null)
                        }}
                        className="flex w-full items-center gap-2 rounded-[10px] px-[10px] py-[9px] text-start text-[0.78125rem] font-semibold"
                      >
                        <span className="min-w-0 flex-1 truncate">{dayLabel(d)}</span>
                        {d.date && (
                          <span className="flex-none font-geist text-[0.65625rem] text-m-faint">
                            {new Date(`${d.date.slice(0, 10)}T00:00:00Z`).toLocaleDateString(planner.language, { day: 'numeric', month: 'short', timeZone: 'UTC' })}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ── Day-specific notes on the assignments (#2163) — the day label
                only appears when the place sits on more than one day. ── */}
            {placeAssignments.some(r => r.assignment.id !== assignmentInDay?.id && r.assignment.notes) && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('mobileTrip.assignmentNotes')}</h3>
                <div className="flex flex-col gap-[6px]">
                  {placeAssignments.filter(r => r.assignment.id !== assignmentInDay?.id && r.assignment.notes).map(({ day, assignment }) => (
                    <div key={assignment.id} className={`${DETAIL_GROUP} px-3 py-2.5`}>
                      {placeAssignments.length > 1 && (
                        <div className="mb-1 text-caption font-semibold text-m-muted">
                          {day.title || t('planner.dayN', { n: (day.day_number ?? planner.days.indexOf(day) + 1) || '?' })}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap text-caption leading-snug text-m-ink [overflow-wrap:anywhere]">{assignment.notes}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ── The bookings attached to this stop (#2012, #2201) ── */}
            {linkedReservations.length > 0 && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('reservations.title')}</h3>
                <div className="flex flex-col gap-[6px]">
                  {linkedReservations.map(res => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => openRes(res)}
                      disabled={!canOpenRes(res)}
                      className={`${DETAIL_GROUP} flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-start`}
                    >
                      <span
                        className="h-2 w-2 flex-none rounded-full"
                        style={{ background: res.status === 'confirmed' ? 'var(--m-st-confirmed)' : 'var(--m-st-pending)' }}
                      />
                      <span dir="auto" className="min-w-0 flex-1 truncate text-control font-semibold">{res.title}</span>
                      <span className="flex-none text-caption text-m-muted">
                        {res.status === 'confirmed' ? t('reservations.confirmed') : t('reservations.pending')}
                      </span>
                      {canOpenRes(res) && <ChevronRight size={14} strokeWidth={2} className="flex-none text-m-faint" />}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ── Participants of the selected day's assignment ── */}
            {!isTourPlace && assignmentInDay && members.length > 1 && (
              <section className="mt-4">
                <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
                  <h3 className={DETAIL_SECTION_TITLE}>{t('inspector.participants')}</h3>
                  {availableMembers.length > 0 && (
                    <MIconBtn
                      variant="neutral"
                      size={34}
                      onClick={() => setParticipantPickerOpen(v => !v)}
                      ariaLabel={t('common.add')}
                      ariaExpanded={participantPickerOpen}
                    >
                      <Plus size={16} strokeWidth={2} aria-hidden />
                    </MIconBtn>
                  )}
                </div>
                <div className={`${DETAIL_GROUP} flex flex-wrap items-center gap-1.5 p-2`}>
                  {activeMembers.map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => removeParticipant(m.id)}
                      disabled={activeMembers.length <= 1}
                      className="flex min-h-10 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-m-rowbr bg-m-sheetop px-2 text-caption font-semibold"
                    >
                      <span className="flex h-[22px] w-[22px] flex-none items-center justify-center overflow-hidden rounded-full bg-m-act text-[0.625rem] font-bold text-m-actfg">
                        {(m.avatar_url || m.avatar)
                          ? <img src={m.avatar_url || avatarSrc(m.avatar)!} alt="" className="h-full w-full object-cover" />
                          : m.username?.[0]?.toUpperCase()}
                      </span>
                      <span className="min-w-0 truncate" dir="auto">{m.username}</span>
                      {activeMembers.length > 1 && <X size={12} className="shrink-0 text-m-muted" aria-hidden />}
                    </button>
                  ))}
                </div>
                {participantPickerOpen && availableMembers.length > 0 && (
                  <div className="mt-[6px] max-h-[160px] overflow-y-auto rounded-[14px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheetop)] p-[6px]">
                    {availableMembers.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => addParticipant(m.id)}
                        className="flex w-full items-center gap-2 rounded-[10px] px-[10px] py-2 text-start text-[0.78125rem] font-semibold"
                      >
                        <span className="flex h-[20px] w-[20px] flex-none items-center justify-center overflow-hidden rounded-full bg-[color:var(--m-ic)] text-[0.5625rem] font-bold text-m-muted">
                          {(m.avatar_url || m.avatar)
                            ? <img src={m.avatar_url || avatarSrc(m.avatar)!} alt="" className="h-full w-full object-cover" />
                            : m.username?.[0]?.toUpperCase()}
                        </span>
                        <span dir="auto" className="min-w-0 flex-1 truncate">{m.username}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ── Files ── */}
            {(placeFiles.length > 0 || canUploadPlaceFiles) && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('inspector.files')}</h3>
                <div className={DETAIL_GROUP}>
                  <div className={`grid items-center gap-x-2 px-3 py-1 ${canUploadPlaceFiles ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-1'}`}>
                    {placeFiles.length > 0 ? (
                      <button type="button" aria-expanded={filesExpanded} onClick={() => setFilesExpanded(v => !v)} className="flex min-h-11 min-w-0 items-center gap-2 text-start text-caption font-semibold">
                        <Paperclip size={16} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
                        <span className="min-w-0">{t('inspector.filesCount', { count: placeFiles.length })}</span>
                        <ChevronDown size={14} className={`shrink-0 text-m-muted ${filesExpanded ? 'rotate-180' : ''}`} aria-hidden />
                      </button>
                    ) : (
                      <p className="flex min-h-11 min-w-0 items-center gap-2 text-caption leading-snug text-m-muted">
                        <Paperclip size={16} strokeWidth={2} className="shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">{t('mobileTrip.filesEmpty')}</span>
                      </p>
                    )}
                    {canUploadPlaceFiles && (
                      <MIconBtn
                        variant="neutral"
                        size={40}
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        ariaLabel={t(uploading ? 'files.uploading' : 'common.upload')}
                        className="border border-m-rowbr !bg-m-sheetop"
                      >
                        <Upload size={17} strokeWidth={2} aria-hidden />
                      </MIconBtn>
                    )}
                  </div>
                  {filesExpanded && placeFiles.length > 0 && (
                    <ul className="divide-y divide-m-rowbr border-t border-m-rowbr">
                      {placeFiles.map(f => {
                        const removal = removalOf(f)
                        return (
                        <li key={f.id} className="flex items-center">
                          <button
                            type="button"
                            onClick={() => openFile(f.url, f.original_name)}
                            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-start"
                          >
                            <FileText size={16} strokeWidth={1.8} className="shrink-0 text-m-muted" aria-hidden />
                            <span dir="auto" className="min-w-0 flex-1 text-caption font-medium [overflow-wrap:anywhere]">{f.original_name}</span>
                            <ExternalLink size={14} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
                          </button>
                          {removal && <MRemoveFileButton removal={removal} name={f.original_name} />}
                        </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </section>
            )}
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleUpload} />

            {place.description && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('places.details.description')}</h3>
                <div className={`${DETAIL_GROUP} px-3 py-2.5`}>
                  <MarkdownText className="text-caption leading-snug text-m-ink [overflow-wrap:anywhere]">{place.description}</MarkdownText>
                </div>
              </section>
            )}
            {place.notes && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('mobileTrip.notes')}</h3>
                <div className={`${DETAIL_GROUP} px-3 py-2.5`}>
                  <MarkdownText className="text-caption leading-snug text-m-ink [overflow-wrap:anywhere]">{place.notes}</MarkdownText>
                </div>
              </section>
            )}
            {place.phone && (
              <a href={`tel:${place.phone}`} className={`${DETAIL_GROUP} mt-4 flex min-h-11 items-center gap-2 px-3 py-2 text-control font-semibold`}>
                <Phone size={16} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
                <span dir="ltr" className="min-w-0 break-words">{place.phone}</span>
              </a>
            )}
            {place.route_geometry && (
              <section className="mt-4">
                <h3 className={SECTION_TITLE}>{t('inspector.trackColor')}</h3>
                <div className={`${DETAIL_GROUP} px-3 py-2.5`}>
                  {isTourPlace ? (
                    <span aria-label={t('inspector.trackColor')} className="block size-6 rounded-full" style={{ background: resolveTrackColor(place) }} />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setColorPickerOpen(v => !v)}
                        aria-expanded={colorPickerOpen}
                        className="flex min-h-8 w-full items-center justify-between gap-3 text-start"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Route size={16} className="shrink-0 text-m-muted" aria-hidden />
                          <span className="truncate text-caption font-semibold">{place.route_color ?? t('inspector.trackColorAuto')}</span>
                        </span>
                        <span className="size-6 shrink-0 rounded-full border border-m-rowbr" style={{ background: resolveTrackColor(place) }} />
                      </button>
                      {colorPickerOpen && (
                        <div className="mt-2 border-t border-m-rowbr pt-2">
                          <TrackColorPicker
                            value={place.route_color ?? null}
                            inheritedColor={inheritedTrackColor(place)}
                            onChange={handleTrackColor}
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>
            )}
            <section className="mt-4">
              <h3 className={SECTION_TITLE}>{t('places.details.fact.rating')}</h3>
              <div className={`${DETAIL_GROUP} px-3 py-1 [&>div]:flex-wrap [&_[role=radio]]:min-h-10 [&_[role=radio]]:min-w-7 [&_[role=radio]]:items-center [&_[role=radio]]:justify-center`}>
                <PlaceRating ratings={place.ratings ?? []} ratingAvg={place.rating_avg} onRate={isTourPlace ? undefined : handleRate} size={18} hideEmptyLabel />
              </div>
            </section>
            {planner.trip && <MTripPlaceVisits trip={planner.trip} place={place} language={language} t={t} />}

          </FormSheetBody>
          {(navTargets.length > 0 || (place.lat != null && place.lng != null) || moreActions.length > 0) && (
            <div className="m-inspector-actions flex flex-none items-center gap-2 border-t border-m-rowbr px-[18px] pb-3 pt-2.5">
              {navTargets.length > 0 && (
                <button
                  type="button"
                  ref={navBtnRef}
                  onClick={openDirections}
                  aria-label={navTargets.length === 1 ? navigationTargetLabel(navTargets[0], t) : t('inspector.navigation')}
                  aria-haspopup={navTargets.length > 1 ? 'menu' : undefined}
                  aria-expanded={navTargets.length > 1 ? navOpen : undefined}
                  className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-m-act px-3 py-1.5 text-body font-semibold text-m-actfg"
                >
                  <Navigation size={16} strokeWidth={2} className="shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">{t('inspector.navigation')}</span>
                </button>
              )}
              {place.lat != null && place.lng != null && (
                <MIconBtn variant="neutral" size={44} onClick={showOnMap} ariaLabel={t('mobileTrip.showOnMap')}>
                  <MapIcon size={16} strokeWidth={2} aria-hidden />
                </MIconBtn>
              )}
              {moreActions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMorePlaceId(place.id)}
                  aria-label={t('mobileNav.more')}
                  aria-haspopup="dialog"
                  className="m-round-control ms-auto grid size-11 shrink-0 place-items-center rounded-full border border-m-rowbr bg-m-ic text-m-ink"
                >
                  <MoreHorizontal size={18} strokeWidth={2} aria-hidden />
                </button>
              )}
            </div>
          )}
          {navOpen && (
            <NavigationMenu
              targets={navTargets}
              anchor={navBtnRef.current}
              onClose={() => setNavOpen(false)}
              title={t('inspector.openWith')}
            />
          )}
        </>
      )}
    </MSheet>
    <MContextMenu open={moreOpen} title={place?.name ?? ''} actions={moreActions} onClose={() => setMorePlaceId(null)} />
    </>
  )
}

function VisitClock({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="sr-only">{label} </span>
      <span dir="ltr">{value}</span>
    </span>
  )
}
