import { JOURNEY_SHARE_PASSWORD_MAX_LENGTH, JOURNEY_SHARE_PASSWORD_MIN_LENGTH, journeySharePasswordSchema } from '@trek/shared'
import { useId, useRef, useState, type ReactNode } from 'react'
import {
  Archive, ArchiveRestore, BellPlus, CalendarClock, Check, ChevronLeft, ChevronRight, Eye, Grid3x3, Image,
  Link as LinkIcon, List, ListChecks, Lock, Luggage, MapPin, MessageCircle, NotebookPen,
  Pencil, Plus, RefreshCw, Settings2, Trash2, Undo2, Unlink, UserMinus, UserPlus, Users, X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import MIconBtn from '../../components/MIconBtn'
import MLinkField from '../../components/MLinkField'
import MSheet from '../../components/MSheet'
import { SHEET_DANGER, SHEET_PRIMARY, SHEET_SECONDARY } from '../trip/sheets/MTripSheetUi'
import {
  FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SheetDateField,
} from '../trip/sheets/PlSheetChrome'
import MToggle from '../../components/MToggle'
import MConfirmSheet from '../settings/MConfirmSheet'
import { useTranslation } from '../../../i18n'
import type { JourneyDetail, JourneyTripAccess } from '../../../store/journeyStore'
import { useJourneySettings, useJourneyTripLinking, type JourneyStatusChoice } from '../../../components/Journey/useJourneySettings'
import {
  SHARE_MAP_EXTRAS, useJourneyShareLink, type JourneyShareLink, type JourneyShareMapExtra,
} from '../../../components/Journey/useJourneyShareLink'
import { useJourneyShareAccess } from '../../../components/Journey/useJourneyShareAccess'
import type { JourneyRecordingPrepState } from '../../../components/Journey/useJourneyRecordingPrep'
import { formatDate } from '../../../utils/formatters'
import { avatarSrc } from '../../../utils/avatarSrc'
import { journeyCoverSrc } from './mobileJourneyMeta'

type SettingsArea = 'profile' | 'trips' | 'linkTrip' | 'people' | 'share' | 'entries' | 'map' | 'status'

const META_BADGE = 'rounded-md bg-m-ic px-2 py-0.5 text-caption font-medium text-m-muted'
const LIST_PANEL = 'divide-y divide-m-rowbr rounded-2xl border border-m-rowbr bg-m-sheetop px-3'
const LIST_ICON = 'grid size-9 flex-none place-items-center rounded-lg bg-m-ic text-m-muted'

interface MJourneySettingsSheetProps {
  journey: JourneyDetail
  onClose: () => void
  onSaved: () => void
  onOpenInvite: () => void
  inviteOpen?: boolean
  onRefresh: () => void
  /** Bring back every suggestion waved away card by card. Absent for a viewer. */
  onRestoreSuggestions?: () => Promise<void> | void
  /** Preparing the recorded days (JRN-03); absent without the Dawarich addon. */
  recordingPrep?: JourneyRecordingPrepState
}

/**
 * shJSettings — cover, name/subtitle, synced trips, contributors, public link
 * with per-section toggles (timeline / gallery / map), archive and delete.
 */
export default function MJourneySettingsSheet({
  journey, onClose, onSaved, onOpenInvite, inviteOpen, onRefresh, onRestoreSuggestions, recordingPrep,
}: MJourneySettingsSheetProps) {
  const { t } = useTranslation()
  const settings = useJourneySettings({ journey, onSaved, onRefresh, onContentChanged: onRefresh })
  const {
    title, setTitle, setSubtitle, saving, unlinkTarget, setUnlinkTarget, showDeleteConfirm,
    setShowDeleteConfirm, handleSave, handleDelete, handleRemoveContributor, confirmUnlink,
  } = settings
  const [area, setArea] = useState<SettingsArea | null>(null)
  const [pendingContributor, setPendingContributor] = useState<JourneyDetail['contributors'][number] | null>(null)
  const formId = useId()
  const [loadingTrips, setLoadingTrips] = useState(false)
  const { availableTrips, linkingTripId, loadAvailableTrips, linkTrip } = useJourneyTripLinking({
    journeyId: journey.id,
    onLinked: () => {
      setArea(currentArea => currentArea === 'linkTrip' ? 'trips' : currentArea)
      onRefresh()
    },
  })
  const coverSrc = journeyCoverSrc(journey.cover_image)

  const openAddTrip = async () => {
    setArea('linkTrip')
    setLoadingTrips(true)
    try { await loadAvailableTrips() } finally { setLoadingTrips(false) }
  }


  const linkedTripIds = journey.trips.map(tr => tr.trip_id)
  const unlinkedTrips = availableTrips.filter(tr => !linkedTripIds.includes(tr.id))

  const areas: Record<SettingsArea, { label: string; Icon: LucideIcon; count?: number }> = {
    profile: { label: t('common.edit'), Icon: Pencil },
    trips: { label: t('journey.detail.syncedTrips'), Icon: Luggage, count: journey.trips.length },
    linkTrip: { label: t('journey.trips.linkTrip'), Icon: Luggage },
    people: { label: t('journey.detail.contributors'), Icon: Users, count: journey.contributors.length },
    share: { label: t('journey.share.publicShare'), Icon: LinkIcon },
    entries: { label: t('journey.settings.entryFields'), Icon: NotebookPen },
    map: { label: t('journey.share.map'), Icon: MapPin },
    status: { label: t('journey.settings.status'), Icon: Archive },
  }
  const groups = [
    { title: t('settings.tabs.display'), ids: ['profile', 'trips', 'status'] },
    { title: t('members.access'), ids: ['people', 'share'] },
    { title: t('settings.tabs.appearance'), ids: ['entries', 'map'] },
  ] as const
  const heading = area ? areas[area].label : t('journey.settings.title')
  const back = () => setArea(area === 'linkTrip' ? 'trips' : null)
  const cancelEdit = () => {
    setTitle(journey.title)
    setSubtitle(journey.subtitle ?? '')
    back()
  }

  const renderArea = () => {
    switch (area) {
      case null:
        return (
          <nav aria-label={t('journey.settings.title')} className="space-y-4">
            {groups.map(({ title, ids }) => (
              <FormSheetSection key={title} title={title}>
                <div className="divide-y divide-m-rowbr">
                  {ids.map(id => {
                    const { label, Icon, count } = areas[id]
                    return (
                      <button key={id} type="button" onClick={() => setArea(id)} className="flex min-h-11 w-full items-center gap-3 py-1.5 text-start first:pt-0 last:pb-0">
                        <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden><Icon size={16} /></span>
                        <span className="min-w-0 flex-1 break-words text-control font-semibold">{label}</span>
                        {count != null && <span className="text-caption tabular-nums text-m-muted">{count}</span>}
                        <ChevronRight size={16} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
                      </button>
                    )
                  })}
                </div>
              </FormSheetSection>
            ))}
          </nav>
        )
      case 'profile':
        return <JourneyProfileFields formId={formId} coverSrc={coverSrc} settings={settings} />
      case 'trips':
        return <JourneyLinkedTrips trips={journey.trips} onUnlink={setUnlinkTarget} />
      case 'linkTrip':
        return (
          <FormSheetSection>
            {loadingTrips || unlinkedTrips.length === 0 ? (
              <p role="status" className="py-2 text-center text-control text-m-muted">
                {t(loadingTrips ? 'common.loading' : 'journey.trips.noTripsAvailable')}
              </p>
            ) : (
              <div className="divide-y divide-m-rowbr">
                {unlinkedTrips.map(trip => (
                  <div key={trip.id} className="flex min-h-12 items-center gap-2.5 py-1.5">
                    <span className={LIST_ICON}><Luggage size={17} aria-hidden /></span>
                    <bdi className="min-w-0 flex-1 break-words text-control font-semibold">{trip.title}</bdi>
                    <button
                      type="button"
                      onClick={() => linkTrip(trip.id)}
                      disabled={linkingTripId != null}
                      className={SHEET_SECONDARY}
                    >
                      {t('journey.trips.link')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </FormSheetSection>
        )
      case 'people':
        return (
          <>
            <div className={LIST_PANEL}>
              {journey.contributors.map(c => (
                <div key={c.user_id} className="flex min-h-14 items-center gap-3 py-2.5">
                  <JourneyPersonAvatar username={c.username} avatar={c.avatar} />
                  <div className="min-w-0 flex-1">
                    <bdi className="block break-words text-control font-semibold">{c.username}</bdi>
                    <span className="text-caption text-m-muted">{t(c.role === 'owner' ? 'members.owner' : c.role === 'editor' ? 'journey.invite.editor' : 'journey.invite.viewer')}</span>
                  </div>
                  {c.role !== 'owner' && (
                    <MIconBtn variant="neutral" size={36}
                      onClick={() => setPendingContributor(c)}
                      ariaLabel={t('journey.contributors.remove')}
                    >
                      <UserMinus size={15} strokeWidth={2} aria-hidden />
                    </MIconBtn>
                  )}
                </div>
              ))}
            </div>

            <MTripAccessList access={journey.trip_access} />
          </>
        )
      case 'share':
        return <MShareSection journeyId={journey.id} />
      case 'entries':
        return <JourneyEntryFields journey={journey} onRestoreSuggestions={onRestoreSuggestions} settings={settings} />
      case 'map':
        return <JourneyMapSettings journey={journey} recordingPrep={recordingPrep} settings={settings} />
      case 'status':
        return <JourneyStatusSettings journey={journey} settings={settings} />
    }
  }

  return (
    <>
      <MSheet open onClose={area ? back : onClose} variant="card" material="glass" ariaLabel={heading} form
        covered={inviteOpen || !!unlinkTarget || showDeleteConfirm || pendingContributor != null}>
        <FormSheetHeader
          icon={Settings2}
          leading={area && (
            <MIconBtn variant="neutral" size={40} onClick={back} ariaLabel={t('common.back')}>
              <ChevronLeft size={19} className="rtl:rotate-180" aria-hidden />
            </MIconBtn>
          )}
          title={heading} subtitle={journey.title} onClose={onClose} closeLabel={t('common.close')}
        />

        <FormSheetBody key={area ?? 'overview'} className="space-y-4">
          {renderArea()}
        </FormSheetBody>

        {(area === 'trips' || area === 'people') && (
          <div className="m-fs-foot flex flex-none justify-end border-t border-m-rowbr px-[18px] pb-4 pt-3">
            <button type="button" onClick={area === 'trips' ? () => void openAddTrip() : onOpenInvite} className={SHEET_PRIMARY}>
              {area === 'trips' ? <Plus size={16} aria-hidden /> : <UserPlus size={16} aria-hidden />}
              {t(area === 'trips' ? 'journey.trips.addTrip' : 'journey.contributors.invite')}
            </button>
          </div>
        )}

        {area === 'profile' && (
          <FormSheetFooter
            onCancel={cancelEdit} cancelLabel={t('common.cancel')} cancelDisabled={saving}
            onSubmit={() => { void handleSave() }} submitDisabled={saving || !title.trim()}
            submitLabel={t(saving ? 'common.saving' : 'common.save')}
          />
        )}
      </MSheet>

      <MConfirmSheet
        open={!!unlinkTarget}
        onClose={() => setUnlinkTarget(null)}
        onConfirm={confirmUnlink}
        title={t('journey.trips.unlinkTrip')}
        message={unlinkTarget ? t('journey.trips.unlinkMessage', { title: unlinkTarget.title }) : ''}
        confirmLabel={t('journey.trips.unlink')}
        cancelLabel={t('common.cancel')}
        danger
      />

      <MConfirmSheet
        open={pendingContributor != null}
        onClose={() => setPendingContributor(null)}
        onConfirm={() => {
          if (pendingContributor) void handleRemoveContributor(pendingContributor, true)
          setPendingContributor(null)
        }}
        title={t('journey.contributors.remove')}
        message={pendingContributor ? t('journey.contributors.removeConfirm', { username: pendingContributor.username }) : ''}
        confirmLabel={t('common.remove')}
        cancelLabel={t('common.cancel')}
        danger
      />

      <MConfirmSheet
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title={t('journey.settings.deleteJourney')}
        message={t('journey.settings.deleteMessage', { title: journey.title })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </>
  )
}

type JourneySettings = ReturnType<typeof useJourneySettings>

function JourneyProfileFields({ formId, coverSrc, settings }: {
  formId: string
  coverSrc: string | null
  settings: JourneySettings
}) {
  const { t } = useTranslation()
  const { title, setTitle, subtitle, setSubtitle, handleCoverUpload } = settings
  const coverRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <FormSheetSection>
        <div className="space-y-3">
          <label htmlFor={`${formId}-name`} className="block space-y-2">
            <span className={FORM_LABEL_CLS}>{t('journey.settings.name')}</span>
            <input id={`${formId}-name`} value={title} onChange={event => setTitle(event.target.value)} className={FIELD_CLS} />
          </label>
          <label htmlFor={`${formId}-subtitle`} className="block space-y-2">
            <span className={FORM_LABEL_CLS}>{t('journey.settings.subtitle')}</span>
            <input id={`${formId}-subtitle`} value={subtitle} onChange={event => setSubtitle(event.target.value)}
              placeholder={t('journey.settings.subtitlePlaceholder')} className={FIELD_CLS} />
          </label>
        </div>
      </FormSheetSection>

      <FormSheetSection title={t('journey.settings.coverImage')}>
        <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
        <button
          type="button"
          onClick={() => coverRef.current?.click()}
          className={`relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-m-rowbr bg-m-sheetop px-3 py-2 text-control font-semibold ${coverSrc ? 'min-h-28' : 'min-h-11'}`}
        >
          {coverSrc && <img src={coverSrc} alt="" className="absolute inset-0 size-full object-cover" />}
          <span className={`relative flex items-center justify-center gap-2 ${coverSrc ? 'rounded-full bg-m-sheetop px-3 py-2' : ''}`}>
            <Image size={16} className="flex-none" aria-hidden />
            {coverSrc ? t('journey.settings.changeCover') : t('journey.settings.addCover')}
          </span>
        </button>
      </FormSheetSection>
    </>
  )
}

function JourneyLinkedTrips({ trips, onUnlink }: {
  trips: JourneyDetail['trips']
  onUnlink: JourneySettings['setUnlinkTarget']
}) {
  const { t, locale } = useTranslation()
  return (
    <div className={LIST_PANEL}>
      {trips.map(trip => (
        <div key={trip.trip_id} className="flex min-h-14 items-center gap-3 py-2.5">
          <span className={LIST_ICON}><Luggage size={17} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <bdi className="block break-words text-control font-semibold">{trip.title}</bdi>
            <div className="mt-1 flex flex-wrap gap-1">
              {trip.start_date && <span className={META_BADGE}>{formatDate(trip.start_date, locale)}</span>}
              <span className={META_BADGE}>{t('mobileJourney.placesCount', { count: trip.place_count ?? 0 })}</span>
            </div>
          </div>
          <MIconBtn variant="neutral" size={36}
            onClick={() => onUnlink({ trip_id: trip.trip_id, title: trip.title })}
            ariaLabel={t('journey.trips.unlinkTrip')}
          >
            <Unlink size={15} strokeWidth={2} aria-hidden />
          </MIconBtn>
        </div>
      ))}
      {trips.length === 0 && (
        <p className="py-3 text-control text-m-muted">{t('journey.trips.noTripsLinkedSettings')}</p>
      )}
    </div>
  )
}

function JourneyEntryFields({ journey, onRestoreSuggestions, settings }: {
  journey: JourneyDetail
  onRestoreSuggestions: MJourneySettingsSheetProps['onRestoreSuggestions']
  settings: JourneySettings
}) {
  const { t } = useTranslation()
  const { savingField, handleFieldToggle, savingPhotoLocation, handlePhotoLocationToggle } = settings
  return (
    <>
      <SheetSection hint={t('journey.settings.entryFieldsHint')}>
        {([
          ['show_verdict', t('journey.settings.showVerdict')],
          ['show_mood', t('journey.settings.showMood')],
          ['show_weather', t('journey.settings.showWeather')],
        ] as const).map(([field, label]) => (
          <ToggleRow
            key={field}
            label={label}
            checked={journey[field] !== 0}
            onChange={next => handleFieldToggle(field, next)}
            disabled={savingField !== null}
          />
        ))}
        {/* Only when there is something to bring back */}
        {onRestoreSuggestions && (journey.dismissed_count ?? 0) > 0 && (
          <button type="button" onClick={() => { void onRestoreSuggestions() }} className={SHEET_SECONDARY}>
            <Undo2 size={14} strokeWidth={2.2} />
            {t('journey.suggestions.restore')}
            <span className="text-m-muted">{journey.dismissed_count ?? 0}</span>
          </button>
        )}
      </SheetSection>
      <SheetSection title={t('journey.settings.photosSection')}>
        <ToggleRow
          label={t('journey.settings.photoLocation')}
          hint={t('journey.settings.photoLocationHint')}
          checked={!!journey.photo_location}
          onChange={() => { void handlePhotoLocationToggle() }}
          disabled={savingPhotoLocation}
        />
      </SheetSection>
    </>
  )
}

function JourneyMapSettings({ journey, recordingPrep, settings }: {
  journey: JourneyDetail
  recordingPrep: MJourneySettingsSheetProps['recordingPrep']
  settings: JourneySettings
}) {
  const { t } = useTranslation()
  const { savingTracks, handleTracksToggle } = settings
  return (
    <>
      <SheetSection title={t('journey.settings.tracks')}>
        <ToggleRow
          label={t('journey.settings.showTripTracks')}
          hint={t('journey.settings.showTripTracksHint')}
          checked={!!journey.show_trip_tracks}
          onChange={handleTracksToggle}
          disabled={savingTracks}
        />
      </SheetSection>

      {recordingPrep && (
        <SheetSection title={t('journey.settings.recordings')}>
          <MRecordingPrepRow prep={recordingPrep} enabled={!!journey.auto_prepare_recordings} />
        </SheetSection>
      )}
    </>
  )
}

function JourneyStatusSettings({ journey, settings }: {
  journey: JourneyDetail
  settings: JourneySettings
}) {
  const { t } = useTranslation()
  const { archiving, setShowDeleteConfirm, handleArchiveToggle, statusChoice, savingStatus, handleStatusChange } = settings
  const statusOptions: Array<{ value: JourneyStatusChoice; label: string }> = [
    { value: 'auto', label: t('journey.settings.statusAuto') },
    { value: 'draft', label: t('journey.status.draft') },
    { value: 'live', label: t('journey.frontpage.live') },
    { value: 'completed', label: t('journey.status.completed') },
  ]
  return (
    <>
      <FormSheetSection>
        <div className="divide-y divide-m-rowbr">
          {statusOptions.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={statusChoice === value} disabled={savingStatus}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-1 py-2 text-start text-control font-medium disabled:opacity-60"
              onClick={() => { void handleStatusChange(value) }}>
              {label}
              {statusChoice === value && <Check size={17} className="flex-none" aria-hidden />}
            </button>
          ))}
        </div>
        <p className="mt-2 px-1 text-caption text-m-muted">
          {t(statusChoice === 'auto' ? 'journey.settings.statusAutoHint' : 'journey.settings.statusManualHint')}
        </p>
      </FormSheetSection>
      <FormSheetSection>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleArchiveToggle} disabled={archiving} className={SHEET_SECONDARY}>
            {journey.status === 'archived' ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
            {t(journey.status === 'archived' ? 'journey.settings.reopenJourney' : 'journey.settings.endJourney')}
          </button>
          <button type="button" onClick={() => setShowDeleteConfirm(true)} className={SHEET_DANGER}>
            <Trash2 size={16} aria-hidden /> {t('journey.settings.delete')}
          </button>
        </div>
      </FormSheetSection>
    </>
  )
}

function JourneyPersonAvatar({ username, avatar }: { username: string; avatar?: string | null }) {
  const src = avatarSrc(avatar)
  return src ? <img src={src} alt="" className="size-9 flex-none rounded-full object-cover" /> : (
    <span className="grid size-9 flex-none place-items-center rounded-full bg-m-ic text-control font-semibold text-m-muted" aria-hidden>
      {(username || '?')[0].toUpperCase()}
    </span>
  )
}

function SheetSection({ title, hint, count, children }: {
  title?: string
  hint?: string
  count?: number
  children: ReactNode
}) {
  return (
    <FormSheetSection title={title && (
      <span className="flex items-center gap-2">
        {title}
        {count != null && <span className="rounded-full bg-m-ic px-2 py-0.5 text-caption text-m-muted">{count}</span>}
      </span>
    )}>
      <div className="space-y-2.5">
        {hint && <p className="text-caption leading-snug text-m-muted">{hint}</p>}
        {children}
      </div>
    </FormSheetSection>
  )
}

/** Who a trip's linked journal lets in (#2683): shown under the contributors, but changed in that trip. */
function MTripAccessList({ access }: { access: JourneyTripAccess[] | undefined }) {
  const { t } = useTranslation()
  if (!access?.length) return null
  return (
    <SheetSection title={t('journey.contributors.viaTrips')} hint={t('journey.contributors.viaTripsHint')} count={access.length}>
      {access.map(a => (
        <div key={`${a.user_id}-${a.trip_id}`} className="flex items-center gap-2.5">
          <JourneyPersonAvatar username={a.username} avatar={a.avatar} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-semibold text-m-ink">{a.username}</span>
            <span className="block truncate font-geist text-caption text-m-faint">{t('journey.contributors.viaTrip', { trip: a.trip_title })}</span>
          </span>
          <span className="text-caption text-m-muted">{t(a.role === 'editor' ? 'journey.invite.editor' : 'journey.invite.viewer')}</span>
        </div>
      ))}
    </SheetSection>
  )
}

/** A switch with its label, an optional icon in front and an optional line under the label. */
function ToggleRow({ icon, label, hint, checked, onChange, disabled }: {
  icon?: ReactNode
  label: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex min-h-12 items-center gap-3 py-2.5">
      {icon && <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden>{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-control font-medium text-m-ink">{label}</div>
        {hint && <div className="mt-1 text-caption leading-snug text-m-muted">{hint}</div>}
      </div>
      <MToggle checked={checked} onChange={onChange} disabled={disabled} ariaLabel={label} />
    </div>
  )
}

/** Preparing the recorded days (JRN-03): the owner's switch, the caller's own status and a fetch by hand. */
function MRecordingPrepRow({ prep, enabled }: { prep: JourneyRecordingPrepState; enabled: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="rounded-[14px] bg-[color:var(--m-ic)] px-3 py-[10px]">
      <div className="flex items-center gap-[11px]">
        <ListChecks size={16} strokeWidth={2} className="flex-none text-m-muted" />
        <div className="min-w-0 flex-1">
          <div className="text-body font-bold">{t('journey.settings.autoPrepare')}</div>
          <div className="font-geist text-caption text-m-muted">{t('journey.settings.autoPrepareHint')}</div>
        </div>
        <MToggle
          checked={enabled}
          onChange={next => { void prep.setEnabled(next) }}
          disabled={prep.saving}
          ariaLabel={t('journey.settings.autoPrepare')}
        />
      </div>
      {prep.statusLine && (
        <div className="mt-2 flex items-center gap-2 border-t border-[color:var(--m-rowbr)] pt-2">
          <div className={`min-w-0 flex-1 font-geist text-caption leading-[1.45] ${prep.statusLine.tone === 'warning' ? 'text-warning' : 'text-m-muted'}`}>
            {prep.statusLine.text}
          </div>
          {prep.canFetch && (
            <button
              type="button"
              onClick={() => { void prep.fetchNow() }}
              disabled={prep.fetching}
              aria-label={t('journey.prep.fetchNow')}
              className="grid h-8 w-8 flex-none place-items-center rounded-full bg-m-card text-m-muted disabled:opacity-50"
            >
              <RefreshCw size={14} strokeWidth={2.2} className={prep.fetching ? 'animate-spin' : undefined} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function MShareSection({ journeyId }: { journeyId: number }) {
  const { t } = useTranslation()
  const {
    link: shareLink, loading, manageable, copied, shareUrl, createLink: createShareLink, togglePerm: toggleSharePerm,
    deleteLink: deleteShareLink, copyLink: copyShareUrl, setProtection,
  } = useJourneyShareLink(journeyId)
  const shareAccess = useJourneyShareAccess(journeyId, shareLink, setProtection)
  if (loading || !manageable) {
    return (
      <FormSheetSection>
        <p role="status" className="text-control text-m-muted">
          {t(loading ? 'common.loading' : 'journey.share.disabled')}
        </p>
      </FormSheetSection>
    )
  }
  return (
    <>
      {!shareLink ? (
        <FormSheetSection>
          <button type="button" onClick={createShareLink} className={`${SHEET_PRIMARY} w-full justify-center`}>
            <LinkIcon size={14} strokeWidth={2.2} aria-hidden />
            {t('journey.share.createLink')}
          </button>
        </FormSheetSection>
      ) : (
        <>
          <SheetSection>
            {shareUrl && (
              <MLinkField
                url={shareUrl}
                copied={copied}
                onCopy={copyShareUrl}
                copyLabel={t('journey.share.copy')}
                copiedLabel={t('journey.share.copied')}
                shareLabel={t('common.share')}
              />
            )}
            {shareAccess.views > 0 && (
              <div className="flex items-center gap-1.5 ps-1 font-geist text-caption text-m-muted">
                <Eye size={12} strokeWidth={2} />
                <span>{t('journey.share.views', { count: shareAccess.views })}</span>
                {shareAccess.lastViewed && <span>{t('journey.share.lastViewed', { date: shareAccess.lastViewed })}</span>}
              </div>
            )}
          </SheetSection>
          <SheetSection title={t('members.access')}>
            <MShareAccess access={shareAccess} />
          </SheetSection>
          <FormSheetSection title={t('share.options')}>
            <div className="divide-y divide-m-rowbr">
              {([
                { key: 'share_timeline' as const, label: t('journey.share.timeline'), icon: List },
                { key: 'share_gallery' as const, label: t('journey.share.gallery'), icon: Grid3x3 },
                { key: 'share_map' as const, label: t('journey.share.map'), icon: MapPin },
              ]).map(({ key, label, icon: Icon }) => (
                <ToggleRow
                  key={key}
                  icon={<Icon size={16} strokeWidth={2} />}
                  label={label}
                  checked={shareLink[key]}
                  onChange={() => toggleSharePerm(key)}
                />
              ))}
              <MShareMapExtras link={shareLink} onToggle={toggleSharePerm} />
              <ToggleRow
                icon={<MessageCircle size={16} strokeWidth={2} />}
                label={t('journey.share.allowComments')}
                hint={shareLink.share_timeline ? t('journey.share.allowCommentsHint') : t('journey.share.needsTimeline')}
                checked={!!shareLink.share_timeline && !!shareLink.allow_comments}
                disabled={!shareLink.share_timeline}
                onChange={() => { void toggleSharePerm('allow_comments') }}
              />
              <ToggleRow
                icon={<BellPlus size={16} strokeWidth={2} />}
                label={t('journey.share.allowFollowers')}
                hint={t('journey.share.allowFollowersHint')}
                checked={!!shareLink.allow_subscriptions}
                onChange={() => { void toggleSharePerm('allow_subscriptions') }}
              />
              {shareLink.allow_subscriptions && <MShareFollowers access={shareAccess} />}
            </div>
          </FormSheetSection>
          <button type="button" onClick={deleteShareLink} className={SHEET_DANGER}>
            <Trash2 size={16} aria-hidden /> {t('journey.share.removeLink')}
          </button>
        </>
      )}
    </>
  )
}

type ShareAccess = ReturnType<typeof useJourneyShareAccess>

/** The addresses following the link (#1669): two counts, the list behind them. */
function MShareFollowers({ access }: { access: ShareAccess }) {
  const { t } = useTranslation()
  const { followers } = access
  if (followers.status !== 'ready' || (followers.count === 0 && followers.pending === 0)) return null
  return (
    <div className="mb-1 ms-[9px] border-s-2 border-[color:var(--m-rowbr)] ps-[16px]">
      <button
        type="button"
        aria-expanded={access.followersOpen}
        onClick={() => access.setFollowersOpen(!access.followersOpen)}
        className="flex flex-wrap items-center gap-1.5 py-[7px] font-geist text-caption"
      >
        <span className="rounded-full bg-[color:var(--m-ic)] px-2 py-0.5 font-semibold text-m-ink">{t('journey.share.followers', { count: followers.count })}</span>
        {followers.pending > 0 && (
          <span className="rounded-full bg-[color:var(--m-ic)] px-2 py-0.5 text-m-muted">{t('journey.share.followersPending', { count: followers.pending })}</span>
        )}
      </button>
      {access.followersOpen && followers.subscribers.map(sub => (
        <div key={sub.id} className="flex items-center gap-2">
          <span className={`min-w-0 flex-1 truncate font-geist text-caption ${sub.confirmed ? 'text-m-ink' : 'text-m-muted'}`}>{sub.email}</span>
          <button
            type="button"
            aria-label={t('journey.share.removeFollower')}
            onClick={() => void access.removeFollower(sub.id)}
            className="flex h-10 w-10 flex-none items-center justify-center text-m-muted"
          >
            <X size={14} strokeWidth={2.2} />
          </button>
        </div>
      ))}
    </div>
  )
}

/** Password and expiry controls for the public share link. */
function MShareAccess({ access }: { access: ShareAccess }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-control font-medium">
          <Lock size={16} className="flex-none text-m-muted" aria-hidden />{t('common.password')}
        </span>
        {access.hasPassword && (
          <button type="button" onClick={() => void access.removePassword()} className={SHEET_DANGER}>{t('common.remove')}</button>
        )}
        <button type="button" onClick={() => access.setPasswordOpen(true)} className={SHEET_SECONDARY}>
          {access.hasPassword ? t('common.change') : t('journey.share.passwordSet')}
        </button>
      </div>
      <div className="space-y-2">
        <span className="flex items-center gap-2 text-control font-medium">
          <CalendarClock size={16} className="flex-none text-m-muted" aria-hidden />{t('journey.share.expires')}
        </span>
        <div className="flex min-w-0 items-center gap-2 [&>div]:min-w-0 [&>div]:flex-1">
          <SheetDateField value={access.expiry} min={access.minExpiry} onChange={access.setExpiry}
            ariaLabel={t('journey.share.expires')} placeholder={t('journey.share.expiresNever')} />
          {access.expiry && (
            <MIconBtn variant="neutral" size={40} ariaLabel={t('journey.share.expiresNever')} onClick={() => access.setExpiry('')}
              className="!bg-m-sheetop"><X size={15} aria-hidden /></MIconBtn>
          )}
        </div>
      </div>
      {access.passwordOpen && <MSharePasswordSheet onSave={access.savePassword} onClose={() => access.setPasswordOpen(false)} />}
    </div>
  )
}

function MSharePasswordSheet({ onSave, onClose }: { onSave: ShareAccess['savePassword']; onClose: () => void }) {
  const { t } = useTranslation()
  const id = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const title = t('journey.share.passwordTitle')
  const valid = journeySharePasswordSchema.safeParse(password).success
  const close = () => { if (!busy) onClose() }
  const submit = async () => {
    if (busy || !valid) return
    setBusy(true)
    try { await onSave(password) } finally { setBusy(false) }
  }
  return (
    <MSheet open onClose={close} variant="card" form ariaLabel={title}>
      <FormSheetHeader icon={Lock} title={title} onClose={close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-3">
        <p className="text-control text-m-muted">{t('journey.share.passwordText')}</p>
        <FormSheetSection>
          <label htmlFor={id} className={`mb-2 block ${FORM_LABEL_CLS}`}>{t('common.password')}</label>
          <input id={id} type="password" autoComplete="new-password" maxLength={JOURNEY_SHARE_PASSWORD_MAX_LENGTH}
            value={password} onChange={event => setPassword(event.target.value)} className={FIELD_CLS} disabled={busy}
            onKeyDown={event => { if (event.key === 'Enter') void submit() }} />
          <p className="mt-2 text-caption text-m-muted">{t('journey.share.passwordRule', { minLength: JOURNEY_SHARE_PASSWORD_MIN_LENGTH })}</p>
        </FormSheetSection>
      </FormSheetBody>
      <FormSheetFooter onCancel={close} cancelLabel={t('common.cancel')} cancelDisabled={busy}
        onSubmit={() => void submit()} submitLabel={t(busy ? 'common.saving' : 'common.save')} submitDisabled={!valid || busy} />
    </MSheet>
  )
}

/** What the shared map shows besides the entries (JRN-04), only while the map is shared. */
function MShareMapExtras({ link, onToggle }: { link: JourneyShareLink; onToggle: (key: JourneyShareMapExtra) => unknown }) {
  const { t } = useTranslation()
  return (
    <div className="my-2 divide-y divide-m-rowbr rounded-xl bg-m-sheetop px-3">
      {SHARE_MAP_EXTRAS.map(({ key, labelKey, hintKey }) => (
        <div key={key} className={`flex items-center gap-3 py-2.5 ${link.share_map ? '' : 'opacity-50'}`}>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-control font-medium">{t(labelKey)}</span>
            <span className="mt-1 text-caption leading-snug text-m-muted">
              {link.share_map ? t(hintKey) : t('journey.share.needsMap')}
            </span>
          </span>
          <MToggle
            checked={!!link.share_map && !!link[key]}
            onChange={() => { void onToggle(key) }}
            ariaLabel={t(labelKey)}
            disabled={!link.share_map}
          />
        </div>
      ))}
    </div>
  )
}
