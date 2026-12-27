import { useState } from 'react'
import { AlertTriangle, CheckCircle, ExternalLink, Fingerprint, ShieldOff, Trash2, Unlink, UserPlus, UserCog, Download, KeyRound, RotateCcw } from 'lucide-react'
import { useAdminUserActions } from '../../../components/Admin/useAdminUserActions'
import type { TranslationFn } from '../../../types'
import { ownAccount } from '../../../pages/admin/adminModel'
import type { useAdmin } from '../../../pages/admin/useAdmin'
import MSheet from '../../components/MSheet'
import MSegmented from '../../components/MSegmented'
import MAdminResetMfaSheet from './MAdminResetMfaSheet'
import MConfirmSheet from '../settings/MConfirmSheet'
import { MAdminButton, MAdminField, MAdminInput, MAdminSecretInput, MAdminSheetFrame } from './MAdminUi'
import { NO_AUTOFILL } from '../../../utils/noAutofill'

interface MAdminSheetsProps {
  admin: ReturnType<typeof useAdmin>
  t: TranslationFn
}

const DOCKER_UPDATE_COMMANDS = `docker pull mauriceboe/trek:latest
docker stop trek && docker rm trek
docker run -d --name trek \\
  -p 3000:3000 \\
  -v /opt/trek/data:/app/data \\
  -v /opt/trek/uploads:/app/uploads \\
  --restart unless-stopped \\
  mauriceboe/trek:latest`

// The admin screen's sheet layer: create user, edit user (incl. passkey reset
// and delete), the "how to update" instructions and the rotate-JWT confirm.
export default function MAdminSheets({ admin, t }: MAdminSheetsProps) {
  const {
    currentUser, editingUser, setEditingUser, editForm, setEditForm,
    showCreateUser, setShowCreateUser, createForm, setCreateForm,
    updateInfo, showUpdateModal, setShowUpdateModal,
    showRotateJwtModal, setShowRotateJwtModal, rotatingJwt,
    handleCreateUser, handleSaveUser,
  } = admin
  const { ownInSettings } = ownAccount(editingUser, currentUser)

  const roleOptions = [
    { value: 'user', label: t('settings.roleUser') },
    { value: 'admin', label: t('settings.roleAdmin') },
  ]


  const userActions = useAdminUserActions(admin, t)
  const { rotateJwt } = userActions


  return (
    <>
      {/* Create user */}
      <MSheet open={showCreateUser} onClose={() => setShowCreateUser(false)} ariaLabel={t('admin.createUser')}>
        <MAdminSheetFrame
          icon={<UserPlus size={19} strokeWidth={1.8} />}
          title={t('admin.createUser')}
          onClose={() => setShowCreateUser(false)}
          footer={
            <>
              <MAdminButton variant="ghost" onClick={() => setShowCreateUser(false)}>
                {t('common.cancel')}
              </MAdminButton>
              <MAdminButton onClick={handleCreateUser}>{t('admin.createUser')}</MAdminButton>
            </>
          }
        >
          <div className="space-y-3">
            <MAdminField label={`${t('settings.username')} *`}>
              <MAdminInput
                type="text"
                value={createForm.username}
                onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                placeholder={t('settings.username')}
                {...NO_AUTOFILL}
              />
            </MAdminField>
            <MAdminField label={`${t('common.email')} *`}>
              <MAdminInput
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                placeholder={t('common.email')}
                {...NO_AUTOFILL}
              />
            </MAdminField>
            <MAdminField label={`${t('common.password')} *`}>
              <MAdminSecretInput
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                placeholder={t('common.password')}
                autoComplete="new-password"
              />
            </MAdminField>
            <MAdminField label={t('settings.role')}>
              <MSegmented
                options={roleOptions}
                value={createForm.role}
                onChange={(role) => setCreateForm((f) => ({ ...f, role }))}
              />
            </MAdminField>
          </div>
        </MAdminSheetFrame>
      </MSheet>

      {/* Edit user */}
      <MSheet open={!!editingUser} onClose={() => setEditingUser(null)} ariaLabel={t('admin.editUser')}>
        <MAdminSheetFrame
          icon={<UserCog size={19} strokeWidth={1.8} />}
          title={t('admin.editUser')}
          onClose={() => setEditingUser(null)}
          footer={
            <>
              <MAdminButton variant="ghost" onClick={() => setEditingUser(null)}>
                {t('common.cancel')}
              </MAdminButton>
              <MAdminButton onClick={handleSaveUser}>{t('common.save')}</MAdminButton>
            </>
          }
        >
          {editingUser && (
            <div className="space-y-3">
              <MAdminField label={t('settings.username')}>
                <MAdminInput
                  type="text"
                  value={editForm.username}
                  onChange={(e) => setEditForm((f) => ({ ...f, username: e.target.value }))}
                  {...NO_AUTOFILL}
                />
              </MAdminField>
              <MAdminField label={t('common.email')} hint={ownInSettings ? t('admin.ownAccountHint') : undefined}>
                <MAdminInput
                  type="email"
                  disabled={ownInSettings}
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  {...NO_AUTOFILL}
                />
              </MAdminField>
              {!ownInSettings && (
                <MAdminField label={t('admin.newPassword')} hint={t('admin.newPasswordHint')}>
                  <MAdminSecretInput
                    value={editForm.password}
                    onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder={t('admin.newPasswordPlaceholder')}
                    autoComplete="new-password"
                  />
                </MAdminField>
              )}
              <MAdminField label={t('settings.role')}>
                <MSegmented
                  options={roleOptions}
                  value={editForm.role}
                  onChange={(role) => setEditForm((f) => ({ ...f, role }))}
                />
              </MAdminField>
              <MUserDangerActions admin={admin} t={t} user={editingUser} />
            </div>
          )}
        </MAdminSheetFrame>
      </MSheet>


      {/* How to update */}
      <MSheet open={showUpdateModal} onClose={() => setShowUpdateModal(false)} ariaLabel={t('admin.update.howTo')}>
        <MAdminSheetFrame
          icon={<Download size={19} strokeWidth={1.8} />}
          title={t('admin.update.howTo')}
          onClose={() => setShowUpdateModal(false)}
          footer={<MAdminButton onClick={() => setShowUpdateModal(false)}>{t('common.close')}</MAdminButton>}
        >
          <div className="space-y-3">
            <p className="font-geist text-[0.625rem] text-m-muted">
              v{updateInfo?.current} → v{updateInfo?.latest}
            </p>
            <p className="text-[0.8125rem] leading-relaxed text-m-ink">
              {(updateInfo?.is_docker === false ? t('admin.update.nonDockerText') : t('admin.update.dockerText')).replace(
                '{version}',
                `v${updateInfo?.latest ?? ''}`,
              )}
            </p>
            {updateInfo?.is_docker === false ? (
              <a
                href="https://github.com/liketrek/TREK/wiki/Updating"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-xl bg-[color:var(--m-ic)] px-3 py-3 text-[0.8125rem] font-bold text-m-ink underline"
              >
                <ExternalLink size={14} className="flex-none" />
                {t('admin.update.wikiLink')}
              </a>
            ) : (
              <pre className="whitespace-pre-wrap break-all rounded-xl bg-m-act p-3 font-mono text-[0.6875rem] leading-relaxed text-m-actfg">
                {DOCKER_UPDATE_COMMANDS}
              </pre>
            )}
            <div className="flex items-start gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--m-st-confirmed)_28%,transparent)] bg-[color:color-mix(in_srgb,var(--m-st-confirmed)_10%,transparent)] px-3 py-2 font-geist text-[0.625rem] leading-relaxed text-m-ink">
              <CheckCircle size={13} className="mt-[1px] flex-none text-[color:var(--m-st-confirmed)]" />
              <span>{t('admin.update.dataInfo')}</span>
            </div>
            {updateInfo?.release_url && (
              <a
                href={updateInfo.release_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--m-st-info)_28%,transparent)] bg-[color:color-mix(in_srgb,var(--m-st-info)_10%,transparent)] px-3 py-2 font-geist text-[0.625rem] font-bold text-[color:var(--m-st-info)] underline"
              >
                <ExternalLink size={13} className="flex-none" />
                {t('admin.update.button')}
              </a>
            )}
          </div>
        </MAdminSheetFrame>
      </MSheet>


      {/* Rotate JWT confirm */}
      <MSheet open={showRotateJwtModal} onClose={() => setShowRotateJwtModal(false)} ariaLabel={t('admin.rotateJwt.title')}>
        <MAdminSheetFrame
          icon={<RotateCcw size={19} strokeWidth={1.8} />}
          title={t('admin.rotateJwt.title')}
          onClose={() => setShowRotateJwtModal(false)}
          footer={
            <>
              <MAdminButton variant="ghost" disabled={rotatingJwt} onClick={() => setShowRotateJwtModal(false)}>
                {t('common.cancel')}
              </MAdminButton>
              <MAdminButton variant="danger" busy={rotatingJwt} onClick={rotateJwt}>
                {t('admin.rotateJwt.confirm')}
              </MAdminButton>
            </>
          }
        >
          <div className="flex gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[color:color-mix(in_srgb,var(--m-st-danger)_12%,transparent)] text-[color:var(--m-st-danger)]">
              <AlertTriangle size={18} strokeWidth={2.2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.8125rem] font-bold text-m-ink">
                {t('admin.rotateJwt.warning')}
              </p>
              <p className="mt-1 font-geist text-[0.625rem] leading-relaxed text-m-muted">
                {t('admin.rotateJwt.body')}
              </p>
            </div>
          </div>
        </MAdminSheetFrame>
      </MSheet>
    </>
  )
}

/**
 * The ways an admin acts on another account from its edit sheet, each behind
 * its own confirm: passkeys, two-factor, the SSO link, and deleting the user.
 */
function MUserDangerActions({ admin, t, user }: { admin: MAdminSheetsProps['admin']; t: TranslationFn; user: NonNullable<MAdminSheetsProps['admin']['editingUser']> }) {
  const { currentUser, setEditingUser, handleDeleteUser, oidcConfigured } = admin
  const editingUser = user
  const { isSelf } = ownAccount(user, currentUser)
  const [showResetPasskeys, setShowResetPasskeys] = useState(false)
  const [resettingPk, setResettingPk] = useState(false)
  const [showResetMfa, setShowResetMfa] = useState(false)
  const [showUnlinkSso, setShowUnlinkSso] = useState(false)
  const userActions = useAdminUserActions(admin, t)

  // The sheet stays open and busy while the reset runs and closes once it worked.
  const resetPasskeys = async () => {
    if (!editingUser) return
    setResettingPk(true)
    try {
      if (await userActions.resetPasskeys(editingUser)) setShowResetPasskeys(false)
    } finally {
      setResettingPk(false)
    }
  }

  return (
    <>
      <div className="border-t border-[color:var(--m-rowbr)] pt-3">
        {!isSelf && (
          <p className="mb-2 font-geist text-[0.625rem] leading-relaxed text-m-muted">
            {t('admin.passkey.resetHint')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!isSelf && (
            <MAdminButton variant="ghost" className="text-[color:var(--m-st-danger)]" onClick={() => setShowResetPasskeys(true)}>
              <Fingerprint size={12} strokeWidth={2.2} />
              {t('admin.passkey.reset')}
            </MAdminButton>
          )}
          {!isSelf && (
            <MAdminButton variant="ghost" className="text-[color:var(--m-st-danger)]" onClick={() => setShowResetMfa(true)}>
              <ShieldOff size={12} strokeWidth={2.2} />
              {t('admin.mfa.reset')}
            </MAdminButton>
          )}
          {/* Unlinking single sign-on, as on the desktop: only once SSO is set up, and never for yourself. */}
          {oidcConfigured && editingUser.id !== currentUser?.id && (
            <MAdminButton variant="ghost" className="text-[color:var(--m-st-danger)]" onClick={() => setShowUnlinkSso(true)}>
              <Unlink size={12} strokeWidth={2.2} />
              {t('admin.sso.unlink')}
            </MAdminButton>
          )}
          <MAdminButton
            variant="danger"
            disabled={editingUser.id === currentUser?.id}
            onClick={() => {
              setEditingUser(null)
              void handleDeleteUser(editingUser)
            }}
          >
            <Trash2 size={12} strokeWidth={2.2} />
            {t('admin.deleteUserTitle')}
          </MAdminButton>
        </div>
      </div>

      {/* Unlink single sign-on confirm */}
      <MConfirmSheet
        open={showUnlinkSso && !!editingUser}
        onClose={() => setShowUnlinkSso(false)}
        title={t('admin.sso.unlink')}
        message={`${t('admin.sso.unlinkHint')} ${t('admin.sso.unlinkConfirm', { name: editingUser?.username ?? '' })}`}
        confirmLabel={t('admin.sso.unlink')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          setShowUnlinkSso(false)
          if (editingUser) void userActions.unlinkSso(editingUser)
        }}
      />

      {/* Reset two-factor confirm */}
      <MAdminResetMfaSheet
        open={showResetMfa}
        onClose={() => setShowResetMfa(false)}
        user={editingUser}
        onReset={userActions.resetMfa}
        t={t}
      />

      {/* Reset passkeys confirm */}
      <MSheet open={showResetPasskeys} onClose={() => setShowResetPasskeys(false)} ariaLabel={t('admin.passkey.reset')}>
        <MAdminSheetFrame
          icon={<KeyRound size={19} strokeWidth={1.8} />}
          title={t('admin.passkey.reset')}
          onClose={() => setShowResetPasskeys(false)}
          footer={
            <>
              <MAdminButton variant="ghost" disabled={resettingPk} onClick={() => setShowResetPasskeys(false)}>
                {t('common.cancel')}
              </MAdminButton>
              <MAdminButton variant="danger" busy={resettingPk} onClick={resetPasskeys}>
                {t('admin.passkey.reset')}
              </MAdminButton>
            </>
          }
        >
          <div className="flex gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[color:color-mix(in_srgb,var(--m-st-danger)_12%,transparent)] text-[color:var(--m-st-danger)]">
              <Fingerprint size={18} strokeWidth={2.2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.8125rem] font-bold text-m-ink">
                {t('admin.passkey.resetConfirm', { name: editingUser?.username ?? '' })}
              </p>
              <p className="mt-1 font-geist text-[0.625rem] leading-relaxed text-m-muted">
                {t('admin.passkey.resetHint')}
              </p>
            </div>
          </div>
        </MAdminSheetFrame>
      </MSheet>
    </>
  )
}
