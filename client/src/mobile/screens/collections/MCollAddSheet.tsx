import { ArrowRight, Check, Loader2, MapPin, MapPinOff, Search, X, MapPinPlus } from 'lucide-react'
import type { Category, TranslationFn } from '../../../types'
import { STATUS_ORDER } from '../../../pages/collections/collectionsModel'
import MSheet from '../../components/MSheet'
import MCollPlaceFields, { MCollPlaceDescription } from './MCollPlaceFields'
import { STATUS_SPEC } from './collectionsMobileModel'
import { AMOUNT_FIELD_CLS, Eyebrow, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'
import { str } from '../../../components/Collections/addPlaceModel'
import { useAddPlaceToCollection } from '../../../components/Collections/useAddPlaceToCollection'

interface MCollAddSheetProps {
  open: boolean
  collectionId: number | null
  collectionName: string
  /** Pickable target lists — used when opened without a fixed collectionId. */
  lists: { id: number; name: string; color?: string | null }[]
  categories: Category[]
  onClose: () => void
  onAdded: () => void
  t: TranslationFn
}

/**
 * "Add a place": maps search that fills the location, then name / category /
 * status / description before saving into the active list (duplicates are
 * reported by the server and surfaced as a toast).
 */
export default function MCollAddSheet({ open, collectionId, collectionName, lists, categories, onClose, onAdded, t }: MCollAddSheetProps) {
  const {
    query, setQuery, results, setResults, searching, name, setName, address, setAddress, categoryId, setCategoryId,
    status, setStatus, description, setDescription, saving, targetId, setTargetId, search, pick, save, positionMissing,
  } = useAddPlaceToCollection({ variant: 'sheet', open, collectionId, collectionName, lists, t, onClose, onAdded })

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={t('collections.addPlace')} form>
      <FormSheetHeader icon={MapPinPlus} title={t('collections.addPlace')} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        {/* List picker — only when opened without a fixed target list */}
        {collectionId == null && (
          <FormSheetSection title={t('collections.pickList')}>
            {lists.length === 0 ? (
              <p className="text-caption text-m-muted">{t('collections.noListsYet')}</p>
            ) : (
              <div className="flex flex-wrap gap-[6px]">
                {lists.map(l => {
                  const on = targetId === l.id
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setTargetId(l.id)}
                      aria-pressed={on}
                      className={formOptionClass(on)}
                    >
                      <span className="h-[8px] w-[8px] flex-none rounded-full" style={{ background: l.color || '#6366F1' }} />
                      {l.name}
                    </button>
                  )
                })}
              </div>
            )}
          </FormSheetSection>
        )}
        {/* Search — picking a result fills the location */}
        <div>
          <form
            role="search"
            className={`${AMOUNT_FIELD_CLS} pe-1`}
            onSubmit={e => {
              e.preventDefault()
              void search()
            }}
          >
            <Search size={15} strokeWidth={2.2} className="flex-none text-m-muted" aria-hidden />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              type="search"
              enterKeyHint="search" placeholder={t('collections.addPlaceSearch')}
              aria-label={t('collections.addPlaceSearch')}
              className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-m-muted"
            />
            <button
              type="submit"
              disabled={!query.trim() || searching}
              aria-label={t('common.search')}
              className="grid size-9 flex-none place-items-center rounded-lg bg-m-ic text-m-ink disabled:opacity-40"
            >
              {searching ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ArrowRight size={16} className="rtl:rotate-180" aria-hidden />}
            </button>
          </form>
          {results.length > 0 && (
            <div className="mt-2 max-h-[210px] divide-y divide-m-rowbr overflow-y-auto rounded-xl border border-m-rowbr bg-m-sheetop">
              <div className="flex items-center justify-between px-3">
                <Eyebrow>{t('common.search')}</Eyebrow>
                <button type="button" onClick={() => setResults([])} aria-label={t('common.close')} className="grid size-11 place-items-center text-m-muted">
                  <X size={16} aria-hidden />
                </button>
              </div>
              {results.map((r, i) => (
                <button key={i} type="button" onClick={() => pick(r)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-start">
                  <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-ic text-m-muted">
                    <MapPin size={14} strokeWidth={2.2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate text-control font-medium text-m-ink">{str(r.name)}</span>
                    {str(r.address) && <span dir="auto" className="block truncate text-caption text-m-muted">{str(r.address)}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <MCollPlaceFields
          name={name}
          onName={setName}
          address={address}
          onAddress={setAddress}
          categoryId={categoryId}
          onCategory={setCategoryId}
          categories={categories}
          t={t}
          afterAddress={positionMissing && (
            <p className="mt-2 flex items-start gap-1.5 text-caption text-m-muted">
              <MapPinOff size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-warning" />
              {t('collections.addNoPositionHint')}
            </p>
          )}
        />

        <FormSheetSection title={t('mobileCollections.status')}>
          {/* Two by two on a phone, so every status label keeps its room */}
          <div className="grid grid-cols-2 gap-2">
            {STATUS_ORDER.map(s => {
              const meta = STATUS_SPEC[s]
              const Icon = meta.icon
              const on = status === s
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  aria-pressed={on}
                  className={`${SELECT_FIELD_CLS} gap-1.5 !px-2.5 py-2 text-start ${on ? '!border-m-act' : ''}`}
                >
                  <Icon size={15} strokeWidth={2} className="flex-none" style={{ color: meta.color }} aria-hidden />
                  <span className="min-w-0 flex-1 break-words leading-tight">{t(meta.labelKey)}</span>
                  <Check size={14} strokeWidth={2.2} className={`flex-none ${on ? '' : 'invisible'}`} aria-hidden />
                </button>
              )
            })}
          </div>
        </FormSheetSection>

        <MCollPlaceDescription value={description} onChange={setDescription} t={t} />
      </FormSheetBody>
      <FormSheetFooter
        onCancel={onClose} cancelLabel={t('common.cancel')}
        onSubmit={() => void save()} submitLabel={t('common.add')} submitDisabled={saving || !name.trim() || targetId == null}
      />
    </MSheet>
  )
}
