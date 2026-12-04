import { Bookmark, BookmarkCheck, Check, CheckCircle2, Loader2, Plus } from 'lucide-react'
import MSheet from '../../mobile/components/MSheet'
import { FormSheetBody, FormSheetHeader, FormSheetSection } from '../../mobile/screens/trip/sheets/PlSheetChrome'
import { useTranslation } from '../../i18n'
import { STATUS_META, nextStatus } from '../../pages/collections/collectionsModel'
import { VISITED_EVERYWHERE_BUSY, useSaveToCollection } from './useSaveToCollection'

/**
 * Mobile counterpart of SaveToCollectionModal — the same store-driven list
 * picker (load lists + membership, toggle the place in/out of each), dressed in
 * the mobile design language (MSheet card, m-* tokens) so it matches the place
 * detail sheet. Rendered instead of the desktop modal on phones (see App.tsx).
 */
export default function MSaveToCollectionSheet() {
  const { target, close, lists, loading, busyId, savedByCollection, unvisited, handleStatus, handleVisitedEverywhere, handleToggle, openCollections } = useSaveToCollection()
  const { t } = useTranslation()
  const title = t('collections.pickList')

  return (
    <MSheet open={!!target} onClose={close} variant="card" material="glass" ariaLabel={title} form>
      <FormSheetHeader
        icon={Bookmark}
        title={title}
        subtitle={<bdi>{target?.name}</bdi>}
        onClose={close}
        closeLabel={t('common.close')}
      />

      <FormSheetBody className="space-y-2">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-m-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : lists.length === 0 ? (
          <FormSheetSection>
            <p className="m-0 mb-3 text-control text-m-muted">{t('collections.noListsYet')}</p>
            <button
              type="button"
              onClick={openCollections}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-m-act px-3 text-control font-semibold text-m-actfg"
            >
              <Plus size={16} aria-hidden />
              {t('collections.newList')}
            </button>
          </FormSheetSection>
        ) : (
          lists.map(list => {
            const entry = savedByCollection.get(list.id)
            const saved = !!entry
            const busy = busyId === list.id
            const statusMeta = entry ? STATUS_META[entry.status] : null
            const StatusIcon = statusMeta?.icon
            return (
              <button
                key={list.id}
                type="button"
                onClick={() => handleToggle(list)}
                disabled={busyId != null}
                aria-pressed={saved}
                className={`flex min-h-12 w-full items-center gap-2.5 rounded-[14px] border px-3 py-2 text-start disabled:opacity-60 ${
                  saved
                    ? 'border-m-rowbr bg-m-sheetop'
                    : 'border-transparent bg-m-ic'
                }`}
              >
                <span
                  className="grid size-9 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted"
                  style={{ color: list.color || undefined }}
                >
                  <Bookmark size={15} strokeWidth={2} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-control font-semibold text-m-ink">{list.name}</span>
                  {/* Saved lists show their own status here instead of the place
                      count — that number matters when picking a list, the status
                      matters once the place is in it (#1469). */}
                  {entry && statusMeta && StatusIcon ? (
                    <span
                      role={entry.can_edit ? 'button' : undefined}
                      tabIndex={entry.can_edit ? 0 : undefined}
                      aria-label={t(statusMeta.labelKey)}
                      onClick={entry.can_edit ? e => { e.preventDefault(); e.stopPropagation(); void handleStatus(entry, nextStatus(entry.status)) } : undefined}
                      onKeyDown={entry.can_edit ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); void handleStatus(entry, nextStatus(entry.status)) } } : undefined}
                      className="mt-0.5 inline-flex items-center gap-1 rounded-lg bg-m-ic px-2 py-0.5 text-caption font-medium"
                      style={{ color: statusMeta.color }}
                    >
                      <StatusIcon size={11} strokeWidth={2.4} />
                      {t(statusMeta.labelKey)}
                    </span>
                  ) : (
                    <span className="mt-px block text-caption text-m-muted">
                      {t('collections.placeCount', { count: list.place_count ?? 0 })}
                    </span>
                  )}
                </span>
                {list.is_owner === false && (
                  <span className="flex-none text-caption text-m-muted">
                    {t('collections.shared')}
                  </span>
                )}
                <span
                  className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full ${
                    saved ? 'bg-m-act text-m-actfg' : 'border border-m-rowbr text-m-muted'
                  }`}
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : saved ? <BookmarkCheck size={14} strokeWidth={2} /> : <Check size={14} strokeWidth={2} />}
                </span>
              </button>
            )
          })
        )}
      </FormSheetBody>

      {unvisited.length > 0 && (
        <div className="flex-none px-[18px] pb-2">
          <button
            type="button"
            onClick={handleVisitedEverywhere}
            disabled={busyId != null}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-m-ic px-3 text-control font-semibold text-m-ink disabled:opacity-60"
          >
            {busyId === VISITED_EVERYWHERE_BUSY
              ? <Loader2 size={14} className="animate-spin" />
              : <CheckCircle2 size={14} strokeWidth={2.2} />}
            {unvisited.length > 1 ? t('collections.markVisitedAll') : t('collections.markVisited')}
          </button>
        </div>
      )}

      {lists.length > 0 && (
        <div className="flex flex-none items-center justify-between gap-2 border-t border-m-rowbr px-[18px] py-3">
          <button
            type="button"
            onClick={openCollections}
            className="min-h-11 text-control font-semibold text-m-ink"
          >
            {t('collections.viewInCollection')}
          </button>
          <button
            type="button"
            onClick={close}
            className="min-h-11 rounded-xl bg-m-ic px-4 text-control font-semibold text-m-ink"
          >
            {t('common.close')}
          </button>
        </div>
      )}
    </MSheet>
  )
}
