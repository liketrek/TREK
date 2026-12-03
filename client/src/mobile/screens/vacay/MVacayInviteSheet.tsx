import { Clock, UserPlus } from 'lucide-react'
import { useVacayUserPicker } from '../../../components/Vacay/useVacayUserPicker'
import { useTranslation } from '../../../i18n'
import { useVacayStore } from '../../../store/vacayStore'
import { type VacayUser } from '../../../types'
import MSheet from '../../components/MSheet'
import { MUserPickerField } from '../../components/MUserPickerList'
import {
  FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'

interface MVacayInviteSheetProps {
  open: boolean
  onClose: () => void
}

export default function MVacayInviteSheet({ open, onClose }: MVacayInviteSheetProps) {
  const { t } = useTranslation()
  const { invite, pendingInvites, cancelInvite } = useVacayStore()
  const { available, selected, selectedUser, sending, send, pickerOpen, togglePicker, pick } = useVacayUserPicker<VacayUser>({
    endpoint: '/addons/vacay/available-users',
    submit: invite,
    successKey: 'vacay.inviteSent',
    errorKey: 'vacay.inviteError',
    sheetOpen: open,
  })
  const title = t('vacay.inviteUser')

  return (
    <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={title} form>
      <FormSheetHeader icon={UserPlus} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <p className="text-control leading-snug text-m-muted">{t('vacay.inviteHint')}</p>
        <FormSheetSection>
          {available.length === 0 ? (
            <p className="text-control text-m-muted">{t('vacay.noUsersAvailable')}</p>
          ) : (
            <MUserPickerField users={available} selected={selected} onPick={pick}
              label={selectedUser?.username ?? ''} placeholder={t('vacay.selectUser')}
              open={pickerOpen} onToggle={togglePicker} fieldClass={SELECT_FIELD_CLS} />
          )}
        </FormSheetSection>
        {pendingInvites.length > 0 && (
          <FormSheetSection title={t('vacay.pending')}>
            <ul className="divide-y divide-m-rowbr">
              {pendingInvites.map(inv => (
                <li key={inv.user_id} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-m-sheetop text-m-muted">
                    <Clock size={16} aria-hidden />
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 break-words text-control font-semibold">{inv.username}</span>
                  <button type="button" onClick={() => cancelInvite(inv.user_id)}
                    className={formOptionClass(false)}>
                    {t('common.cancel')}
                  </button>
                </li>
              ))}
            </ul>
          </FormSheetSection>
        )}
      </FormSheetBody>
      <FormSheetFooter onCancel={onClose} cancelLabel={t('common.cancel')}
        onSubmit={() => void send(onClose)} submitDisabled={!selected || sending}
        submitLabel={t(sending ? 'common.loading' : 'vacay.sendInvite')} />
    </MSheet>
  )
}
