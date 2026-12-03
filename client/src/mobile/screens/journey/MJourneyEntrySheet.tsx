import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Briefcase, Camera, Plus, Image, Images, X, MapPin, Search, Locate, Trash2, ChevronUp, ChevronDown, EyeOff, Play, NotebookPen } from 'lucide-react'
import { useIsTouch } from '../../../hooks/useIsTouch'
import { useTouchDragBridge } from '../../../hooks/useTouchDragBridge'
import MSheet from '../../components/MSheet'
import MIconBtn from '../../components/MIconBtn'
import MToggle from '../../components/MToggle'
import { SHEET_PRIMARY, SHEET_SECONDARY } from '../trip/sheets/MTripSheetUi'
import { AMOUNT_FIELD_CLS, FIELD_AREA_CLS, FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS, SheetDateField } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'
import { useAutoGrow } from '../../../hooks/useAutoGrow'
import { useTranslation } from '../../../i18n'
import CustomTimePicker from '../../../components/shared/CustomTimePicker'
import { isVideoFile } from '../../../utils/videoPoster'
import type { ResilientResult, UploadProgress } from '../../../utils/uploadQueue'
import type { JourneyEntry, JourneyPhoto, GalleryPhoto, JourneyTrip } from '../../../store/journeyStore'
import { photoUrl, posterlessVideo } from '../../../pages/journeyDetail/JourneyDetailPage.helpers'
import { ProviderPicker, type EntryPhotoPickerFrameProps } from '../../../components/Journey/JourneyDetailPageProviderPicker'
import { MOBILE_MOODS, MOBILE_WEATHERS } from './mobileJourneyMeta'
import MJourneyEntryRead from './MJourneyEntryRead'
import MJourneyVerdict from './MJourneyVerdict'
import { useJourneyEntryForm, type PendingProviderGroup } from '../../../components/Journey/useJourneyEntryForm'

const NO_PROVIDERS: { id: string; name: string }[] = []
const INPUT_ACTION = `${SELECT_FIELD_CLS} min-w-0 justify-center gap-1.5 py-2 text-center leading-tight disabled:opacity-40`

function EntryPhotoPickerSheet({ title, subtitle, onClose, footer, children }: EntryPhotoPickerFrameProps) {
  const { t } = useTranslation()
  return (
    <MSheet open onClose={onClose} variant="fullscreen" ariaLabel={title}>
      <FormSheetHeader icon={Images} title={title} subtitle={subtitle} onClose={onClose} closeLabel={t('common.close')} />
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {footer}
    </MSheet>
  )
}

/**
 * A picked mood chip: its colour as the frame and the label, a light wash of it
 * behind. The frame is the full colour because a tint alone left the grey neutral
 * mood looking like the chips at rest on a dark sheet (#2905).
 */
function moodChipActiveStyle(color: string): CSSProperties {
  return { background: `${color}33`, color, borderColor: color }
}

// A clip with no poster to show: the tinted tile and play mark the gallery grid
// gives it, since an <img> asked for its thumbnail draws the broken glyph (#2341).
function ClipTile() {
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-[color:var(--m-ic)]">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur">
        <Play size={12} className="ml-[1px]" fill="currentColor" />
      </span>
    </span>
  )
}

interface MJourneyEntrySheetProps {
  entry: JourneyEntry
  galleryPhotos: GalleryPhoto[]
  quickCapture?: boolean
  readOnly?: boolean
  /**
   * Given to an editor reading an entry (#3007): the sheet opens as the read view
   * and a pencil in its header switches to the editor, without closing it.
   */
  onEdit?: () => void
  userId?: number
  trips?: JourneyTrip[]
  /**
   * The photo providers (Immich, Synology Photos) connected for this user. The
   * journey screen asks once when it opens, so the sheet has the answer the
   * moment it appears instead of probing again and growing a button later (#2908).
   */
  photoProviders?: { id: string; name: string }[]
  /** The optional fields this journey still keeps (discussion #2299). Values are never cleared. */
  showVerdict?: boolean
  showMood?: boolean
  showWeather?: boolean
  /**
   * Move this entry within its day.
   *
   * The desktop feed has arrows beside every card; the phone had no way to
   * reorder at all, so a day's stops stayed in whatever order they were written
   * (discussion #2299). Absent when the entry is alone on its day, is a
   * suggestion, or the reader cannot edit.
   */
  onMoveEarlier?: () => void
  onMoveLater?: () => void
  /** Wave a trip-derived suggestion away. Only ever passed for a skeleton. */
  onDismiss?: () => void
  onClose: () => void
  onSave: (data: Record<string, unknown>, existingEntryId?: number) => Promise<number>
  onUploadPhotos: (entryId: number, files: File[], cbs?: { onProgress?: (p: UploadProgress) => void }) => Promise<ResilientResult<JourneyPhoto>>
  onAddProviderPhotos?: (entryId: number, group: PendingProviderGroup) => Promise<void>
  onDelete?: () => void
  onDone: () => void
  /** The comment thread under the entry (#1702), shown while it is read. */
  comments?: ReactNode
}

/**
 * shJEntry — the journey entry sheet: title, photos (upload / from gallery /
 * connected provider), markdown story, pros & cons, date + time, location
 * search, mood (4), weather (6) and tags. Read-only for viewer contributors.
 */
export default function MJourneyEntrySheet(props: MJourneyEntrySheetProps) {
  const { entry, readOnly, showVerdict = true, showMood = true, showWeather = true, comments, onEdit, onClose } = props
  if (readOnly) {
    return <MJourneyEntryRead entry={entry} showVerdict={showVerdict} showMood={showMood} showWeather={showWeather}
      comments={comments} onEdit={onEdit} onClose={onClose} />
  }
  return <MJourneyEntryEditor {...props} />
}

function MJourneyEntryEditor({
  entry, galleryPhotos, quickCapture = false, userId = 0, trips = [], photoProviders: providers = NO_PROVIDERS,
  showVerdict = true, showMood = true, showWeather = true, onMoveEarlier, onMoveLater, onDismiss,
  onClose, onSave, onUploadPhotos, onAddProviderPhotos, onDelete, onDone,
}: MJourneyEntrySheetProps) {
  const { t } = useTranslation()
  const {
    title, setTitle, story, setStory, entryDate, setEntryDate, entryTime, setEntryTime,
    locationName, locationLat, locationQuery, locationResults, showLocationResults, setShowLocationResults,
    locating, locationError, mood, setMood, weather, setWeather, statsExcluded, setStatsExcluded, tripSuggestion,
    isDraft, setIsDraft, pros, setPros, cons, setCons, tags, setTags, tagInput, setTagInput, saving, uploadProgress,
    photos, photoOrder, canReorder, pendingFiles, setPendingFiles, pendingPreviews, setPendingProviderGroups, queueProviderPhotos,
    showGalleryPick, setShowGalleryPick, isDirty, availableGalleryPhotos, queuedProviderPhotos, providerAssetIds,
    contextLocation, offersStatsToggle, addVerdictRow, verdictRowRef, addTag, handleSave, handleFileChange,
    pickGalleryPhoto, removePhoto, searchLocation, pickLocation, handleUseCurrentLocation,
  } = useJourneyEntryForm({
    entry, journeyId: entry.journey_id, trips, galleryPhotos, onSave, onUploadPhotos, onAddProviderPhotos, onDone,
    quickCapture, withTags: true, inlineLocateError: true,
  })
  // A long press picks a photo up and a drag sets its place (#2851), on the
  // touch bridge the plan's rows use: a finger never starts an HTML5 drag.
  const sortable = canReorder
  const isTouch = useIsTouch()
  useTouchDragBridge(isTouch && sortable)
  const [showExternal, setShowExternal] = useState(false)
  const [externalProvider, setExternalProvider] = useState<string | null>(null)
  const [captureOnly, setCaptureOnly] = useState(quickCapture)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  // The story grows with its lines instead of slicing the fourth one in half.
  const storyRef = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(storyRef, story)

  const activeProvider = externalProvider || providers[0]?.id || null
  const providerExistingAssetIds = providerAssetIds(activeProvider)
  const providerPickerOpen = !captureOnly && showExternal && !!activeProvider
  const closeProviderPicker = () => setShowExternal(false)

  const handleClose = () => {
    if (!captureOnly && isDirty && !window.confirm(t('journey.editor.discardChangesConfirm'))) return
    onClose()
  }

  const heading = entry.id === 0 ? t('journey.detail.newEntry') : t('journey.detail.editEntry')
  const LocationIcon = locationLat == null ? Search : MapPin

  const entryDetails = (
    <>
      {offersStatsToggle && (
        <div className="flex min-h-11 items-center gap-3 py-2">
          <span className={`min-w-0 flex-1 ${FORM_LABEL_CLS}`}>{t('journey.editor.statsExcluded')}</span>
          <MToggle checked={statsExcluded} onChange={setStatsExcluded} ariaLabel={t('journey.editor.statsExcluded')} />
        </div>
      )}

      {/* Kept among the contributors until it is ready (#696). */}
      <div className="flex min-h-11 items-center gap-3 py-2">
        <span className={`min-w-0 flex-1 ${FORM_LABEL_CLS}`}>{t('journey.editor.draft')}</span>
        <MToggle checked={isDraft} onChange={setIsDraft} ariaLabel={t('journey.editor.draft')} />
      </div>
    </>
  )

  const optionalDetails = (
    <>
      {showMood && !captureOnly && <FormSheetSection title={t('journey.editor.mood')}>
        <div className="flex flex-wrap gap-1.5">
          {MOBILE_MOODS.map(m => {
            const active = mood === m.id
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMood(active ? '' : m.id)}
                className={`${formOptionClass(active)} max-w-full`}
                style={active ? moodChipActiveStyle(m.color) : undefined}
              >
                <m.icon size={15} strokeWidth={2} className="shrink-0" aria-hidden />
                {t(m.labelKey)}
              </button>
            )
          })}
        </div>
      </FormSheetSection>}

      {/* Weather */}
      {showWeather && <FormSheetSection title={t('journey.editor.weather')}>
        <div className="flex flex-wrap gap-1.5">
          {MOBILE_WEATHERS.map(w => {
            const active = weather === w.id
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={active}
                onClick={() => setWeather(active ? '' : w.id)}
                className={`${formOptionClass(active)} max-w-full`}
              >
                <w.icon size={15} strokeWidth={2} className="shrink-0" aria-hidden />
                {t(w.labelKey)}
              </button>
            )
          })}
        </div>
      </FormSheetSection>}

      {/* Tags */}
      {!captureOnly && (
        <FormSheetSection title={t('mobileJourney.tags')}>
          {!!tags.length && <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            {tags.map(tag => (
              <span key={tag} className="inline-flex min-w-0 max-w-full items-center rounded-full bg-m-sheetop ps-3 text-control">
                <bdi className="min-w-0 truncate">{tag}</bdi>
                <button type="button" onClick={() => setTags(prev => prev.filter(x => x !== tag))} aria-label={`${t('common.delete')} ${tag}`}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-m-muted">
                  <X size={14} aria-hidden />
                </button>
              </span>
            ))}
          </div>}
          <div className="flex gap-2">
            <input
              dir="auto"
              value={tagInput}
              onChange={e => setTagInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  addTag()
                }
              }}
              onBlur={addTag}
              placeholder={t('mobileJourney.addTag')}
              aria-label={t('mobileJourney.addTag')}
              className={FIELD_CLS}
            />
            <MIconBtn variant="neutral" size={44} disabled={!tagInput.trim()} onClick={addTag}
              ariaLabel={t('mobileJourney.addTag')} className="!bg-m-sheetop">
              <Plus size={16} aria-hidden />
            </MIconBtn>
          </div>
        </FormSheetSection>
      )}
    </>
  )

  const editor = (
    <MSheet
      open
      onClose={handleClose}
      variant="card"
      form
      ariaLabel={heading}
      covered={providerPickerOpen}
    >
      <FormSheetHeader icon={NotebookPen} title={<span className="max-[359px]:text-body">{heading}</span>}
        onClose={handleClose} closeLabel={t('common.cancel')} />

      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <div className="grid gap-3">
            <label className="grid gap-1.5">
              <span className={FORM_LABEL_CLS}>{t('common.title')}</span>
              <input dir="auto" value={title} onChange={e => setTitle(e.target.value)}
                placeholder={t('journey.editor.titlePlaceholder')} className={FIELD_CLS} />
            </label>
            <label className="grid gap-1.5">
              <span className={FORM_LABEL_CLS}>{t('collab.notes.content')}</span>
              <textarea ref={captureOnly ? undefined : storyRef} rows={captureOnly ? 2 : 3} dir="auto"
                value={story} onChange={e => setStory(e.target.value)}
                placeholder={t('journey.editor.writeStory')} className={FIELD_AREA_CLS} />
            </label>
          </div>
        </FormSheetSection>

        <FormSheetSection title={t('journey.photos')}>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} onClick={e => { (e.target as HTMLInputElement).value = '' }} />
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleFileChange} onClick={e => { (e.target as HTMLInputElement).value = '' }} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => (captureOnly ? cameraRef : fileRef).current?.click()}
                disabled={saving}
                aria-label={captureOnly || uploadProgress ? undefined : t('journey.editor.uploadPhotos')}
                className={`${INPUT_ACTION} flex-[1_1_7rem]`}
              >
                {uploadProgress ? (
                  <>
                    <span className="h-[14px] w-[14px] shrink-0 animate-spin rounded-full border-2 border-[color:var(--m-rowbr)] border-t-m-muted" />
                    <span className="min-w-0 break-words">{t('journey.editor.uploadingProgress', { done: String(uploadProgress.done), total: String(uploadProgress.total) })}</span>
                  </>
                ) : (
                  <>
                    {captureOnly ? <Camera size={14} strokeWidth={2.2} className="shrink-0" /> : <Plus size={14} strokeWidth={2.2} className="shrink-0" />}
                    <span className="min-w-0 break-words">{captureOnly ? t('journey.photo.add') : t('common.upload')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (captureOnly) { fileRef.current?.click(); return }
                  setShowGalleryPick(v => !v)
                  setShowExternal(false)
                }}
                disabled={!captureOnly && galleryPhotos.length === 0}
                aria-expanded={captureOnly ? undefined : showGalleryPick}
                className={`${INPUT_ACTION} flex-[1_1_7rem] ${!captureOnly && showGalleryPick ? '!border-m-act' : ''}`}
              >
                <Image size={14} strokeWidth={2} className="shrink-0" />
                <span className="min-w-0 break-words">{captureOnly ? t('journey.share.gallery') : t('journey.editor.fromGallery')}</span>
              </button>
              {/* Immich/Synology, the same source the desktop editor offers (#1808).
                  Only shown once a provider is actually connected: on a phone a
                  button that can only say "nothing connected" is not worth its width. */}
              {!captureOnly && providers.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setShowExternal(true); setShowGalleryPick(false) }}
                  disabled={saving}
                  aria-haspopup="dialog"
                  className={`${INPUT_ACTION} flex-[1_1_7rem]`}
                >
                  <Images size={14} strokeWidth={2} className="shrink-0" />
                  <span className="min-w-0 break-words">{t('journey.editor.externalPhotos')}</span>
                </button>
              )}
            </div>

            {!captureOnly && queuedProviderPhotos > 0 && (
              <button
                type="button"
                onClick={() => setPendingProviderGroups([])}
                className="mt-2 rounded-full border border-[color:var(--m-rowbr)] px-3 py-[5px] font-geist text-[0.65625rem] font-semibold text-m-muted"
              >
                {queuedProviderPhotos} {t('journey.editor.externalPhotosQueued')} {t('common.clear')}
              </button>
            )}

            {!captureOnly && showGalleryPick && (
                  <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-m-rowbr bg-m-sheetop p-2">
                <div className="grid grid-cols-5 gap-[6px]">
                  {availableGalleryPhotos.map(gp => (
                    <button
                      key={gp.id}
                      type="button"
                      className="relative w-full overflow-hidden rounded-lg"
                      style={{ paddingTop: '100%' }}
                      onClick={() => pickGalleryPhoto(gp)}
                    >
                      {posterlessVideo(gp) ? (
                        <ClipTile />
                      ) : (
                        <img src={photoUrl(gp)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                  {availableGalleryPhotos.length === 0 && (
                    <div className="col-span-full py-3 text-center font-geist text-[0.6875rem] text-m-faint">
                      {t('journey.editor.allPhotosAdded')}
                    </div>
                  )}
                </div>
              </div>
            )}
        {(photos.length > 0 || pendingFiles.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-2" data-touch-drag={sortable ? '' : undefined}>
            {photos.map((p, idx) => (
              <div
                key={p.id}
                {...(sortable ? photoOrder.dragProps(idx) : {})}
                className={`relative h-16 w-16 overflow-hidden rounded-[13px] transition-opacity ${
                  photoOrder.dragIndex === idx ? 'opacity-40' : ''
                } ${photoOrder.overIndex === idx && photoOrder.dragIndex !== idx ? 'ring-2 ring-[color:var(--m-act)]' : ''}`}
              >
                {posterlessVideo(p) ? (
                  <ClipTile />
                ) : (
                  <img src={photoUrl(p)} alt="" className="h-full w-full object-cover" />
                )}
                {idx > 0 && photos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => photoOrder.makeFirst(idx)}
                    className="absolute bottom-[3px] start-[3px] rounded-full bg-black/60 px-[6px] py-[1px] font-geist text-[0.5rem] font-bold text-white"
                  >
                    {t('journey.editor.photoFirst')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removePhoto(p)}
                  aria-label={t('common.delete')}
                  className="absolute end-[3px] top-[3px] flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
            {pendingFiles.map((f, i) => (
              <div key={`pending-${i}`} className="relative h-16 w-16 overflow-hidden rounded-[13px]">
                {/* A clip in an <img> is a broken-image glyph (issue #2341). */}
                {isVideoFile(f) ? (
                  <video src={pendingPreviews[i]} className="h-full w-full object-cover" muted playsInline preload="metadata" />
                ) : (
                  <img src={pendingPreviews[i]} alt="" className="h-full w-full object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                  aria-label={t('common.delete')}
                  className="absolute end-[3px] top-[3px] flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}
        </FormSheetSection>

        <FormSheetSection>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)] gap-2">
            <div className="min-w-0">
              <div className={`${FORM_LABEL_CLS} mb-1.5`}>{t('journey.editor.date')}</div>
                  <SheetDateField value={entryDate} onChange={setEntryDate} ariaLabel={t('journey.editor.date')} />
            </div>
            <div className="min-w-0">
              <div className={`${FORM_LABEL_CLS} mb-1.5`}>{t('mobileJourney.time')}</div>
                  <CustomTimePicker value={entryTime} onChange={setEntryTime} aria-label={t('mobileJourney.time')} />
            </div>
          </div>
          <div className="mt-3">
            <div className={`${FORM_LABEL_CLS} mb-1.5`}>{t('journey.editor.location')}</div>
            <div className={`${AMOUNT_FIELD_CLS} pe-0`}>
              <LocationIcon size={15} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
              <input
                dir="auto"
                value={locationQuery || locationName}
                onChange={e => searchLocation(e.target.value)}
                onFocus={() => { if (locationResults.length > 0) setShowLocationResults(true) }}
                enterKeyHint="search" placeholder={t('journey.editor.searchLocation')} aria-label={t('journey.editor.location')}
                className="min-w-0 flex-1 bg-transparent py-2 text-control text-m-ink outline-none placeholder:text-m-muted"
              />
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                aria-label={t('journey.editor.useCurrentLocation')}
                className="grid size-11 shrink-0 place-items-center rounded-xl text-m-muted disabled:opacity-50"
              >
                {locating
                  ? <span className="block h-[13px] w-[13px] animate-spin rounded-full border-2 border-[color:var(--m-rowbr)] border-t-m-muted" />
                  : <Locate size={16} strokeWidth={2} aria-hidden />}
              </button>
            </div>
            {showLocationResults && locationResults.length > 0 && (
              <div className="mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-m-rowbr bg-m-sheetop">
                {locationResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => pickLocation(r)}
                    className="flex min-h-11 w-full items-center gap-2 border-b border-m-rowbr px-3 py-2 text-start last:border-0"
                  >
                    <MapPin size={15} className="shrink-0 text-m-muted" aria-hidden />
                    <span className="min-w-0">
                      <span dir="auto" className="block truncate text-control font-semibold">{r.name}</span>
                      {r.address && <span dir="auto" className="block truncate text-caption text-m-muted">{r.address}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {locating && <p role="status" className="mt-1.5 text-caption text-m-muted">{t('common.loading')}</p>}
            {locationError && <p role="alert" className="mt-1.5 text-caption text-[color:var(--m-st-danger)]">{locationError}</p>}
          </div>
          {tripSuggestion.trip && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-m-rowbr bg-m-sheetop p-2.5">
              <Briefcase size={15} strokeWidth={2} className="flex-none text-m-muted" />
              <bdi className="min-w-0 flex-1 truncate text-control font-semibold text-m-ink">{tripSuggestion.trip.title}</bdi>
              <button type="button" onClick={() => void tripSuggestion.link()} disabled={tripSuggestion.linking}
                className="min-h-11 rounded-full bg-m-act px-3 py-1 text-control font-semibold text-m-actfg disabled:opacity-50">
                {t('journey.trips.linkTrip')}
              </button>
            </div>
          )}
        </FormSheetSection>

        {!captureOnly && showVerdict && (
          <MJourneyVerdict value={{ pros, cons }} editor={{
            setRows: { pros: setPros, cons: setCons },
            addRow: addVerdictRow,
            fieldRef: verdictRowRef,
          }} />
        )}
        {optionalDetails}
        <FormSheetSection title={t('settings.title')}>
          <div className="divide-y divide-m-rowbr">{entryDetails}</div>
          {(onMoveEarlier || onMoveLater) && (
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-m-rowbr pt-2">
              <button type="button" className={INPUT_ACTION} onClick={onMoveEarlier} disabled={!onMoveEarlier}>
                <ChevronUp size={16} className="shrink-0" aria-hidden /> {t('dayplan.moveUp')}
              </button>
              <button type="button" className={INPUT_ACTION} onClick={onMoveLater} disabled={!onMoveLater}>
                <ChevronDown size={16} className="shrink-0" aria-hidden /> {t('dayplan.moveDown')}
              </button>
            </div>
          )}
        </FormSheetSection>
        {/* A suggestion is not deleted, it is put down: the row survives so the trip
            sync does not offer the same place again (discussion #2299).

            Its own row at the foot of the fields rather than among the buttons: the
            sentence is longer than a button label and wrapped into two lines between
            Delete and Cancel. Full width, it reads as what it is, an alternative to
            saving this suggestion rather than a fourth thing competing with them. */}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className={`${SELECT_FIELD_CLS} gap-2 py-2 text-start`}
          >
            <EyeOff size={15} strokeWidth={2} className="flex-none text-m-muted" />
            <span className="min-w-0 flex-1 font-semibold">{t('journey.suggestions.dismiss')}</span>
          </button>
        )}
      </FormSheetBody>

      {captureOnly ? <div className="m-fs-foot flex flex-none items-center gap-2 border-t border-[color:var(--m-rowbr)] px-[18px] pb-4 pt-3">
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={t('common.delete')}
            className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] text-[color:var(--m-st-danger)]"
          >
            <Trash2 size={15} strokeWidth={2} />
          </button>
        )}
        {captureOnly && (
          <button
            type="button"
            onClick={() => setCaptureOnly(false)}
            className={`${SHEET_SECONDARY} whitespace-nowrap`}
          >
            {t('journey.editor.addDetails')}
          </button>
        )}
        <button
          type="button"
          onClick={handleClose}
          className={`${SHEET_SECONDARY} ms-auto`}
        >
          {t('common.cancel')}
        </button>
        <button type="button" onClick={handleSave} disabled={saving} className={SHEET_PRIMARY}>
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </div> : (
        <FormSheetFooter onDelete={onDelete} deleteLabel={t('common.delete')}
          onCancel={handleClose} cancelLabel={t('common.cancel')}
          onSubmit={handleSave} submitLabel={saving ? t('common.saving') : t('common.save')} submitDisabled={saving} />
      )}
    </MSheet>
  )

  return (
    <>
      {editor}
      {providerPickerOpen && activeProvider && (
        <ProviderPicker
          key={`${activeProvider}-${entryDate}`}
          provider={activeProvider}
          userId={userId}
          entries={[entry]}
          trips={trips}
          existingAssetIds={providerExistingAssetIds}
          initialDate={entryDate}
          contextLocation={contextLocation}
          initialEntryId={entry.id || null}
          entryPicker={{ providers, onSelectProvider: setExternalProvider, Frame: EntryPhotoPickerSheet }}
          onClose={closeProviderPicker}
          onAdd={async groups => {
            queueProviderPhotos(activeProvider, groups)
            closeProviderPicker()
          }}
        />
      )}
    </>
  )
}
