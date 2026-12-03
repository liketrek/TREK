import { ChevronRight, MapPin, Star, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import CountryFlag from '../../../components/shared/CountryFlag'
import MSheet from '../../components/MSheet'
import {
  FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection,
} from '../trip/sheets/PlSheetChrome'
import { SHEET_DANGER, SHEET_SECONDARY } from '../trip/sheets/MTripSheetUi'
import { type AtlasCountryActionsOptions, useAtlasCountryActions } from '../../../pages/atlas/useAtlasCountryActions'

const markTint = 'bg-[rgba(47,163,122,.16)] text-[color:var(--m-st-confirmed)]' // theme-lint-disable — fixed tint from the design's option rows
const bucketTint = 'bg-[rgba(232,161,58,.16)] text-[color:var(--m-st-pending)]' // theme-lint-disable — fixed tint from the design's option rows
const removeTint = 'bg-[color:color-mix(in_srgb,var(--m-st-danger)_16%,transparent)] text-[color:var(--m-st-danger)]'

interface OptionRowProps {
  icon: LucideIcon
  tint: string
  title: string
  hint: string
  onClick: () => void
}

function OptionRow({ icon: Icon, tint, title, hint, onClick }: OptionRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-start active:bg-m-rowbr"
    >
      <span className={`grid size-8 flex-none place-items-center rounded-lg ${tint}`}>
        <Icon size={16} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-control font-semibold text-m-ink">{title}</span>
        <span className="mt-0.5 block text-caption text-m-muted">{hint}</span>
      </span>
      <ChevronRight size={16} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
    </button>
  )
}

interface MAtlasCountryPopupProps {
  /** The country actions' state and setters, and what confirming a mark or unmark runs. */
  atlas: AtlasCountryActionsOptions & { executeConfirmAction: () => void | Promise<void> }
}

/**
 * Country/region tap popup: mark visited, add to bucket list (with target
 * month) or remove again. Same flows and API calls as the desktop popup,
 * rendered as the mobile card sheet.
 */
export default function MAtlasCountryPopup({ atlas }: MAtlasCountryPopupProps) {
  const { t, confirmAction, setConfirmAction, executeConfirmAction } = atlas
  const { bucketDate, setBucketDate, onWishlist, markCountry, markRegion, unmarkRegion, addBucketForDate, removeBucket } =
    useAtlasCountryActions(atlas)

  const a = confirmAction
  const close = () => setConfirmAction(null)
  const choosingRegion = a?.type === 'choose-region'
  const unmarkingRegion = a?.type === 'unmark-region'
  const unmarking = a?.type === 'unmark' || unmarkingRegion
  const confirming = a?.type === 'mark' || unmarking

  return (
    <MSheet open={!!a} onClose={close} variant="card" form ariaLabel={a?.name}>
      {a && (
        <>
          <FormSheetHeader
            leading={
              <span className="grid size-10 flex-none place-items-center rounded-[13px] bg-m-ic" aria-hidden>
                {a.code.length === 2 ? <CountryFlag code={a.code} size={24} /> : <MapPin size={18} />}
              </span>
            }
            title={a.name}
            subtitle={choosingRegion || unmarkingRegion ? a.countryName : undefined}
            onClose={close}
            closeLabel={t('common.close')}
          />
          <FormSheetBody>
            {(a.type === 'choose' || choosingRegion) && (
              <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic">
                <OptionRow
                  icon={MapPin} tint={markTint}
                  title={t('atlas.markVisited')}
                  hint={t(choosingRegion ? 'atlas.markRegionVisitedHint' : 'atlas.markVisitedHint')}
                  onClick={choosingRegion ? () => void markRegion(true) : () => void markCountry()}
                />
                <OptionRow
                  icon={Star} tint={bucketTint}
                  title={t('atlas.addToBucket')} hint={t('atlas.addToBucketHint')}
                  onClick={() => setConfirmAction({ ...a, type: 'bucket' })}
                />
                {!choosingRegion && onWishlist && (
                  <OptionRow
                    icon={Trash2} tint={removeTint}
                    title={t('atlas.removeFromBucket')} hint={t('atlas.removeFromBucketHint')}
                    onClick={() => void removeBucket()}
                  />
                )}
              </div>
            )}
            {confirming && (
              <FormSheetSection>
                <p className="text-control text-m-muted">
                  {t(unmarkingRegion ? 'atlas.confirmUnmarkRegion' : unmarking ? 'atlas.confirmUnmark' : 'atlas.confirmMark')}
                </p>
              </FormSheetSection>
            )}
            {a.type === 'bucket' && (
              <FormSheetSection>
                <label className="block space-y-1.5">
                  <span className={FORM_LABEL_CLS}>{t('atlas.bucketWhen')}</span>
                  <input type="month" value={bucketDate} onChange={(e) => setBucketDate(e.target.value)} className={FIELD_CLS} />
                </label>
              </FormSheetSection>
            )}
          </FormSheetBody>
          {a.type === 'mark' && (
            <FormSheetFooter onCancel={close} cancelLabel={t('common.cancel')}
              onSubmit={() => void executeConfirmAction()} submitLabel={t('atlas.markVisited')} />
          )}
          {unmarking && (
            <div className="m-fs-foot flex flex-none flex-wrap justify-end gap-2 border-t border-m-rowbr px-[18px] pb-4 pt-3">
              <button type="button" onClick={close} className={SHEET_SECONDARY}>{t('common.cancel')}</button>
              <button type="button" onClick={() => void (unmarkingRegion ? unmarkRegion() : executeConfirmAction())} className={SHEET_DANGER}>
                {t('atlas.unmark')}
              </button>
            </div>
          )}
          {a.type === 'bucket' && (
            <FormSheetFooter
              onCancel={() => setConfirmAction({ ...a, type: a.regionCode ? 'choose-region' : 'choose' })}
              cancelLabel={t('common.back')} onSubmit={() => void addBucketForDate()} submitLabel={t('atlas.addToBucket')}
            />
          )}
        </>
      )}
    </MSheet>
  )
}
