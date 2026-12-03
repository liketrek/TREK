import { ChevronDown, Clock, Crown, Loader2, LogOut, Share2, X } from 'lucide-react'
import { COLLECTION_ROLES, type CollectionMember, type CollectionRole } from '@trek/shared'
import { useCollectionSharing } from '../../../components/Collections/useCollectionSharing'
import type { TranslationFn } from '../../../types'
import { avatarSrc } from '../../../utils/avatarSrc'
import MIconBtn from '../../components/MIconBtn'
import MSheet from '../../components/MSheet'
import { FIELD_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'
import { CancelPill, PrimaryPill } from './MCollSheetKit'

interface MCollShareSheetProps {
  open: boolean
  collectionId: number | null
  collectionName: string
  isOwner: boolean
  members: CollectionMember[]
  onClose: () => void
  onAfterLeave: () => void
  t: TranslationFn
}

function MemberAvatar({ member }: { member: CollectionMember }) {
  const src = member.avatar ? avatarSrc(member.avatar) : null
  return (
    <span className="grid size-9 flex-none place-items-center overflow-hidden rounded-full bg-m-ic text-caption font-semibold text-m-ink" aria-hidden>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : (member.username || '?').charAt(0).toUpperCase()}
    </span>
  )
}

function MemberRole({ member, canManage, disabled, busy, onSetRole, t }: {
  member: CollectionMember
  canManage: boolean
  disabled: boolean
  busy: boolean
  onSetRole: (userId: number, role: CollectionRole) => void
  t: TranslationFn
}) {
  const role = member.role ?? 'editor'
  if (member.is_owner || member.status === 'pending') {
    const Icon = member.is_owner ? Crown : Clock
    return (
      <span className="flex max-w-[42%] items-center gap-1 rounded-lg bg-m-ic px-2 py-1 text-caption leading-tight text-m-ink">
        <Icon size={13} className="flex-none text-m-muted" aria-hidden />
        {t(member.is_owner ? 'collections.share.owner' : 'collections.share.pending')}
      </span>
    )
  }
  if (!canManage) return <span className="text-caption text-m-muted">{t(`collections.role.${role}`)}</span>

  return (
    <div className="relative min-w-0 max-w-[44%]">
      <select
        value={role}
        aria-label={`${t('collections.role.label')}: ${member.username}`}
        disabled={disabled}
        onChange={event => {
          const nextRole = COLLECTION_ROLES.find(value => value === event.target.value)
          if (nextRole && nextRole !== role) onSetRole(member.user_id, nextRole)
        }}
        className={`${FIELD_CLS} appearance-none ps-2 pe-6 text-caption disabled:opacity-50`}
      >
        {COLLECTION_ROLES.map(value => <option key={value} value={value}>{t(`collections.role.${value}`)}</option>)}
      </select>
      {busy
        ? <Loader2 size={13} className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 animate-spin text-m-muted" aria-hidden />
        : <ChevronDown size={13} className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-m-muted" aria-hidden />}
    </div>
  )
}

/** Sharing and access to a saved list, with direct role selection for its owner. */
export default function MCollShareSheet({
  open, collectionId, collectionName, isOwner, members, onClose, onAfterLeave, t,
}: MCollShareSheetProps) {
  const {
    currentUserId, availableUsers, sortedMembers, selectedUserId, setSelectedUserId, inviteRole, setInviteRole,
    inviting, confirmLeave, setConfirmLeave, leaving, busyUserId, setRole, cancel, remove, handleInvite, handleLeave,
  } = useCollectionSharing({ open, collectionId, isOwner, members, onAfterLeave, t, singleBusySlot: true })
  const busyMember = busyUserId('role')
  const selectedUser = availableUsers.find(user => user.id === selectedUserId)

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={t('collections.share.title')} form>
      <FormSheetHeader
        icon={Share2} title={t('collections.share.titleNamed', { name: collectionName })}
        onClose={onClose} closeLabel={t('common.close')}
      />
      <FormSheetBody className="space-y-4">
        {isOwner && (
          <FormSheetSection title={t('collections.share.invite')}>
            {availableUsers.length === 0 ? (
              <p className="m-0 text-control text-m-muted">{t('collections.share.noUsers')}</p>
            ) : (
              <>
                <div className="relative">
                  <select
                    className={`${FIELD_CLS} appearance-none pe-8`}
                    aria-label={t('collections.share.inviteUser')}
                    value={selectedUser?.id ?? ''}
                    disabled={inviting}
                    onChange={event => {
                      const user = availableUsers.find(candidate => String(candidate.id) === event.target.value)
                      setSelectedUserId(user?.id ?? null)
                    }}
                  >
                    <option value="">{t('collections.share.inviteUser')}</option>
                    {availableUsers.map(user => <option key={user.id} value={user.id}>{user.username}</option>)}
                  </select>
                  <ChevronDown size={15} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-m-muted" aria-hidden />
                </div>
                <div role="group" aria-label={t('collections.role.label')} className="mt-2 flex flex-wrap gap-1.5">
                  {COLLECTION_ROLES.map(role => (
                    <button
                      key={role} type="button" onClick={() => setInviteRole(role)}
                      aria-pressed={inviteRole === role} disabled={inviting}
                      className={`${formOptionClass(inviteRole === role)} flex-auto justify-center`}
                    >
                      {t(`collections.role.${role}`)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </FormSheetSection>
        )}

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-body font-semibold text-m-ink">
            {t('collections.share.members')}
            <span className="rounded-full bg-m-ic px-2 py-0.5 text-caption tabular-nums text-m-muted">{sortedMembers.length}</span>
          </h3>
          <ul className="divide-y divide-m-rowbr rounded-[14px] border border-m-rowbr bg-m-sheetop">
            {sortedMembers.map(member => {
              const pending = member.status === 'pending'
              return (
                <li key={member.user_id} className="flex min-h-14 items-center gap-2 px-2.5 py-2">
                  <MemberAvatar member={member} />
                  <div className="min-w-0 flex-1">
                    <div dir="auto" className="truncate text-control font-medium text-m-ink">
                      {member.username}
                      {member.user_id === currentUserId && <span className="font-normal text-m-muted"> ({t('collections.share.you')})</span>}
                    </div>
                    {member.email && !pending && <div dir="ltr" className="truncate text-caption text-m-muted">{member.email}</div>}
                  </div>
                  <MemberRole
                    member={member}
                    canManage={isOwner}
                    disabled={collectionId == null || busyMember != null}
                    busy={busyMember === member.user_id}
                    onSetRole={(id, role) => void setRole(id, role)}
                    t={t}
                  />
                  {isOwner && !member.is_owner && collectionId != null && (
                    <MIconBtn
                      variant="neutral" size={40} disabled={busyMember != null}
                      ariaLabel={`${t(pending ? 'collections.share.cancel' : 'collections.share.remove')}: ${member.username}`}
                      onClick={() => void (pending ? cancel(member.user_id) : remove(member.user_id))}
                    >
                      <X size={15} className="text-m-muted" aria-hidden />
                    </MIconBtn>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        {!isOwner && (
          <FormSheetSection>
            <p className="mb-2 mt-0 text-control text-m-muted">{t('collections.share.memberHint')}</p>
            {confirmLeave ? (
              <>
                <p className="mb-3 text-control text-m-ink">{t('collections.share.leaveConfirm')}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <CancelPill onClick={() => setConfirmLeave(false)}>{t('common.cancel')}</CancelPill>
                  <PrimaryPill onClick={() => void handleLeave()} disabled={leaving} className="!bg-[color:var(--m-st-danger)] !text-white">
                    {leaving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <LogOut size={14} aria-hidden />}
                    {t('collections.share.leave')}
                  </PrimaryPill>
                </div>
              </>
            ) : (
              <button
                type="button" onClick={() => setConfirmLeave(true)}
                className={`${SELECT_FIELD_CLS} gap-2 py-2 text-start !text-danger`}
              >
                <LogOut size={15} className="flex-none" aria-hidden />
                {t('collections.share.leave')}
              </button>
            )}
          </FormSheetSection>
        )}
      </FormSheetBody>
      {isOwner && availableUsers.length > 0 && (
        <FormSheetFooter
          onCancel={onClose} cancelLabel={t('common.cancel')}
          onSubmit={() => void handleInvite()} submitLabel={t('collections.share.sendInvite')}
          submitDisabled={collectionId == null || !selectedUser || inviting}
        />
      )}
    </MSheet>
  )
}
