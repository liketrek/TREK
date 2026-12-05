import { Eye, EyeOff, Share2 } from 'lucide-react'
import { useVacayShareActions } from '../../../components/Vacay/useVacayShareActions'
import { useVacayUserPicker } from '../../../components/Vacay/useVacayUserPicker'
import { useTranslation } from '../../../i18n'
import { useVacayStore } from '../../../store/vacayStore'
import MIconBtn from '../../components/MIconBtn'
import MSheet from '../../components/MSheet'
import { MUserPickerField } from '../../components/MUserPickerList'
import {
  FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'

interface MVacayShareSheetProps {
  open: boolean
  onClose: () => void
}

export default function MVacayShareSheet({ open, onClose }: MVacayShareSheetProps) {
  const { t } = useTranslation()
  const { incomingShares, outgoingShares, shareWith } = useVacayStore()
  const { available, selected, setSelected, selectedUser, sending, send, pickerOpen, togglePicker, pick } = useVacayUserPicker({
    endpoint: '/addons/vacay/shares/available-users',
    submit: shareWith,
    successKey: 'vacay.shareSent',
    errorKey: 'vacay.shareFailed',
    sheetOpen: open,
  })
  const { toggleHidden, remove } = useVacayShareActions()
  const title = t('vacay.sharedCalendars')

  return (
    <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={title} form>
      <FormSheetHeader icon={Share2} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <p className="text-control leading-snug text-m-muted">{t('vacay.shareCalendarHint')}</p>
        <FormSheetSection>
          {available.length === 0 ? (
            <p className="text-control text-m-muted">{t('vacay.noUsersAvailable')}</p>
          ) : (
            <MUserPickerField users={available} selected={selected} onPick={pick}
              label={selectedUser?.username ?? ''} placeholder={t('vacay.selectUser')}
              open={pickerOpen} onToggle={togglePicker} fieldClass={SELECT_FIELD_CLS} />
          )}
        </FormSheetSection>
        {incomingShares.length > 0 && (
          <FormSheetSection title={t('vacay.sharedWithYou')}>
            <ul className="divide-y divide-m-rowbr">
              {incomingShares.map(share => (
                <li key={share.id} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                  <span dir="auto" className="flex min-w-0 flex-1 items-center gap-2 break-all text-control font-semibold">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: share.color }} aria-hidden />
                    {share.username}
                  </span>
                  <MIconBtn variant="glass" size={40} onClick={() => toggleHidden(share.id, !share.hidden)}
                    ariaLabel={t(share.hidden ? 'vacay.showInCalendar' : 'vacay.hideFromCalendar')}>
                    {share.hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                  </MIconBtn>
                  <button type="button" onClick={() => remove(share.id)} className={formOptionClass(false)}>
                    {t('vacay.remove')}
                  </button>
                </li>
              ))}
            </ul>
          </FormSheetSection>
        )}
        {outgoingShares.length > 0 && (
          <FormSheetSection title={t('vacay.youShareWith')}>
            <ul className="divide-y divide-m-rowbr">
              {outgoingShares.map(share => (
                <li key={share.id} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-m-sheetop text-m-muted">
                    <Share2 size={16} aria-hidden />
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 break-words text-control font-semibold">{share.username}</span>
                  <button type="button" onClick={() => remove(share.id)} className={formOptionClass(false)}>
                    {t('vacay.stopSharing')}
                  </button>
                </li>
              ))}
            </ul>
          </FormSheetSection>
        )}
      </FormSheetBody>
      {available.length > 0 && (
        <FormSheetFooter onCancel={onClose} cancelLabel={t('common.cancel')}
          onSubmit={() => void send(() => setSelected(null))} submitDisabled={!selected || sending}
          submitLabel={t(sending ? 'common.loading' : 'vacay.share')} />
      )}
    </MSheet>
  )
}
