import { Check, Search, UserPlus } from 'lucide-react';
import type { ContributorInviteFrameProps } from '../../../components/Journey/ContributorInviteDialog';
import { TripMemberAvatar } from '../../../components/Trips/TripMemberAvatar';
import { useTranslation } from '../../../i18n';
import { avatarSrc } from '../../../utils/avatarSrc';
import MSheet from '../../components/MSheet';
import {
  FIELD_CLS,
  FormSheetBody,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetSection,
} from '../trip/sheets/PlSheetChrome';
import { formOptionClass } from '../trip/sheets/formOptionClass';

export default function MJourneyInviteFrame({
  users,
  loading,
  search,
  onSearch,
  selectedUserId,
  onSelectUser,
  role,
  roles,
  onRoleChange,
  sending,
  onClose,
  onInvite,
}: ContributorInviteFrameProps) {
  const { t } = useTranslation();
  const title = t('journey.contributors.invite');
  const close = () => {
    if (!sending) onClose();
  };
  return (
    <MSheet open onClose={close} variant="card" material="glass" ariaLabel={title} form>
      <FormSheetHeader icon={UserPlus} title={title} onClose={close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-m-muted"
              aria-hidden
            />
            <input
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={t('journey.contributors.searchPlaceholder')}
              aria-label={t('journey.contributors.searchUser')}
              className={`${FIELD_CLS} ps-9`}
            />
          </div>
          <div className="mt-2 max-h-52 divide-y divide-m-rowbr overflow-y-auto">
            {loading || users.length === 0 ? (
              <p role="status" className="px-2 py-3 text-control text-m-muted">
                {t(loading ? 'common.loading' : 'journey.contributors.noUsers')}
              </p>
            ) : (
              users.map((u) => {
                const selected = selectedUserId === u.id;
                return (
                  <button
                    type="button"
                    key={u.id}
                    onClick={() => onSelectUser(u.id)}
                    aria-pressed={selected}
                    className="flex min-h-12 w-full items-center gap-2.5 px-1 py-1.5 text-start"
                  >
                    <TripMemberAvatar username={u.username} avatarUrl={avatarSrc(u.avatar)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-control font-semibold">{u.username}</span>
                      {u.email && <span className="block truncate text-caption text-m-muted">{u.email}</span>}
                    </span>
                    {selected && <Check size={17} className="flex-none" aria-hidden />}
                  </button>
                );
              })
            )}
          </div>
        </FormSheetSection>
        <FormSheetSection title={t('journey.invite.role')}>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('journey.invite.role')}>
            {roles.map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => onRoleChange(r)}
                aria-pressed={role === r}
                className={`${formOptionClass(role === r)} flex-[1_1_auto] justify-center text-center`}
              >
                {t(`journey.invite.${r}`)}
              </button>
            ))}
          </div>
        </FormSheetSection>
      </FormSheetBody>
      <FormSheetFooter
        onCancel={close}
        cancelLabel={t('common.cancel')}
        cancelDisabled={sending}
        onSubmit={() => void onInvite()}
        submitDisabled={!selectedUserId || sending}
        submitLabel={t(sending ? 'journey.invite.inviting' : 'journey.invite.invite')}
      />
    </MSheet>
  );
}
