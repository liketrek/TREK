import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Crown,
  FileDown,
  Link2,
  LogOut,
  Pencil,
  Plus,
  Puzzle,
  RefreshCw,
  Settings2,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useCostsMode } from '../../../../components/Budget/useCostsMode';
import CustomSelect from '../../../../components/shared/CustomSelect';
import { focusRevealedEditor } from '../../../../components/shared/dialogFocus';
import { LinkedJournalIcon } from '../../../../components/Trips/LinkedJournalIcon';
import { TripJournalLinkSection } from '../../../../components/Trips/TripJournalLinkSection';
import { TripMemberAvatar } from '../../../../components/Trips/TripMemberAvatar';
import { useTripAddonRows } from '../../../../components/Trips/useTripAddonRows';
import { useTripJournalSectionVisible } from '../../../../components/Trips/useTripJournalLink';
import {
  SHARE_OPTIONS,
  useShareLink,
  useTripInviteLink,
  useTripMembers,
  type ListedMember,
} from '../../../../components/Trips/useTripShare';
import { useTranslation } from '../../../../i18n';
import type { Trip } from '../../../../types';
import MChip from '../../../components/MChip';
import MIconBtn from '../../../components/MIconBtn';
import MLinkField from '../../../components/MLinkField';
import MSheet from '../../../components/MSheet';
import MToggle from '../../../components/MToggle';
import MConfirmSheet from '../../settings/MConfirmSheet';
import MTripOfflinePage from './MTripOfflinePage';
import { SHEET_PILL as PILL, SHEET_ROUND as ROUND, SHEET_ROUND_PRIMARY as ROUND_PRIMARY } from './MTripSheetUi';
import { FIELD_CLS, FormSheetBody, FormSheetHeader, FormSheetSection } from './PlSheetChrome';

const PRIMARY_ACTION =
  'flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-m-act px-3 py-2 text-control font-semibold text-m-actfg disabled:opacity-40';
const SECONDARY_ACTION =
  'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-m-rowbr bg-m-sheetop px-2.5 py-2 text-control font-medium disabled:opacity-40';

interface MTripSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  tripId: number;
  tripTitle?: string;
  trip?: Trip | null;
  onEdit?: () => void;
  onExport?: () => void;
  onMembersChanged?: () => void;
  costsMemberCount?: number;
}

type Question =
  | { kind: 'transfer'; id: number; name: string }
  | { kind: 'remove'; id: number; self: boolean }
  | { kind: 'guest'; id: number }
  | { kind: 'unlinkJournal'; confirm: () => void };

function Section({
  title,
  count,
  hint,
  children,
}: {
  title?: string;
  count?: number;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <FormSheetSection
      title={
        title && (
          <span className="flex items-center gap-2">
            {title}
            {count != null && (
              <span className="rounded-full bg-m-ic px-2 py-0.5 text-caption text-m-muted">{count}</span>
            )}
          </span>
        )
      }
    >
      <div className="space-y-2.5">
        {hint && <p className="text-caption leading-snug text-m-muted">{hint}</p>}
        {children}
      </div>
    </FormSheetSection>
  );
}

/** A person of the trip: the avatar, the name with its badges, and the round actions. */
function PersonRow({
  name,
  avatarUrl,
  badges,
  children,
}: {
  name: ReactNode;
  avatarUrl: string | null;
  badges?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-[44px] items-center gap-[10px]">
      <TripMemberAvatar username={typeof name === 'string' ? name : '?'} avatarUrl={avatarUrl} size={34} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <span className="min-w-0 truncate text-control font-semibold text-m-ink">{name}</span>
        {badges}
      </div>
      {children}
    </div>
  );
}

function ShareLinkSection({ tripId }: { tripId: number }) {
  const { t } = useTranslation();
  const link = useShareLink(tripId);
  if (link.loading) return null;
  return (
    <Section title={t('share.linkTitle')} hint={t('share.linkHint')}>
      <div className="flex flex-wrap gap-1.5">
        {[...link.sections, ...SHARE_OPTIONS].map((option) => {
          const always = 'always' in option && !!option.always;
          const on = !!link.perms[option.key];
          return (
            <MChip
              key={option.key}
              active={on}
              pressable
              className={`min-h-10 ${always ? 'opacity-70' : ''}`}
              onClick={() => {
                if (!always) void link.setPerm(option.key, !on);
              }}
            >
              {on && <Check size={12} strokeWidth={2.4} />}
              {t(option.label)}
            </MChip>
          );
        })}
      </div>
      {link.url ? (
        <>
          <MLinkField
            url={link.url}
            copied={link.copied}
            onCopy={() => void link.copy()}
            copyLabel={t('common.copy')}
            copiedLabel={t('common.copied')}
            shareLabel={t('common.share')}
          />
          <button
            type="button"
            onClick={() => void link.remove()}
            className={`${SECONDARY_ACTION} w-full text-[color:var(--m-st-danger)]`}
          >
            <Trash2 size={13} strokeWidth={2.2} /> {t('share.deleteLink')}
          </button>
        </>
      ) : (
        <button type="button" onClick={() => void link.create()} className={PRIMARY_ACTION}>
          <Link2 size={14} strokeWidth={2.2} /> {t('share.createLink')}
        </button>
      )}
    </Section>
  );
}

function InviteLinkSection({ tripId }: { tripId: number }) {
  const { t } = useTranslation();
  const invite = useTripInviteLink(tripId);
  if (invite.loading) return null;
  return (
    <Section title={t('trip.invite.linkTitle')} hint={t('trip.invite.linkHint')}>
      {invite.url ? (
        <>
          <MLinkField
            url={invite.url}
            copied={invite.copied}
            onCopy={() => void invite.copy()}
            copyLabel={t('common.copy')}
            copiedLabel={t('common.copied')}
            shareLabel={t('common.share')}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void invite.create()}
              disabled={invite.busy}
              className={SECONDARY_ACTION}
            >
              <RefreshCw size={13} strokeWidth={2.2} /> {t('trip.invite.regenerate')}
            </button>
            <button
              type="button"
              onClick={() => void invite.remove()}
              disabled={invite.busy}
              className={`${SECONDARY_ACTION} text-[color:var(--m-st-danger)]`}
            >
              <Trash2 size={13} strokeWidth={2.2} /> {t('trip.invite.disable')}
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => void invite.create()} disabled={invite.busy} className={PRIMARY_ACTION}>
          <UserPlus size={14} strokeWidth={2.2} /> {t('trip.invite.create')}
        </button>
      )}
    </Section>
  );
}

type Members = ReturnType<typeof useTripMembers>;
type Translate = ReturnType<typeof useTranslation>['t'];
type Ask = (question: Question) => void;

/** What a question says and what its button does, by the kind of question. */
function questionWords(question: Question | null, t: Translate): { text: string; action: string; title?: string } {
  if (!question) return { text: '', action: '' };
  if (question.kind === 'unlinkJournal')
    return {
      title: t('trip.journal.unlinkTitle'),
      text: t('trip.journal.unlinkMessage'),
      action: t('trip.journal.unlink'),
    };
  if (question.kind === 'transfer')
    return { text: t('members.confirmTransfer', { name: question.name }), action: t('members.makeOwner') };
  if (question.kind === 'guest') return { text: t('members.confirmRemoveGuest'), action: t('members.removeAccess') };
  return question.self
    ? { text: t('members.confirmLeave'), action: t('members.leaveTrip') }
    : { text: t('members.confirmRemove'), action: t('members.removeAccess') };
}

/** Make owner and remove (or leave) beside a member, as far as the reader may. */
function MemberActions({ member, m, ask }: { member: ListedMember; m: Members; ask: Ask }) {
  const { t } = useTranslation();
  const self = member.id === m.user?.id;
  const canRemove = self || (m.canManageMembers && member.role !== 'owner');
  return (
    <>
      {m.isCurrentOwner && member.role !== 'owner' && (
        <button
          type="button"
          aria-label={t('members.makeOwner')}
          disabled={m.transferringId === member.id}
          onClick={() => ask({ kind: 'transfer', id: member.id, name: member.username })}
          className={ROUND}
        >
          <Crown size={14} strokeWidth={2} />
        </button>
      )}
      {canRemove && (
        <button
          type="button"
          aria-label={self ? t('members.leaveTrip') : t('members.removeAccess')}
          disabled={m.removingId === member.id}
          onClick={() => ask({ kind: 'remove', id: member.id, self })}
          className={ROUND}
        >
          {self ? <LogOut size={14} strokeWidth={2} /> : <UserMinus size={14} strokeWidth={2} />}
        </button>
      )}
    </>
  );
}

/** The badges beside a member's name: you, and the owner's crown. */
function MemberBadges({ member, m }: { member: ListedMember; m: Members }) {
  const { t } = useTranslation();
  return (
    <>
      {member.id === m.user?.id && (
        <span className={`${PILL} bg-[color:var(--m-ic)] text-m-muted`}>{t('members.you')}</span>
      )}
      {member.role === 'owner' && (
        <span className={`${PILL} bg-m-act text-m-actfg`}>
          <Crown size={9} strokeWidth={2.4} />
          {t('members.owner')}
        </span>
      )}
    </>
  );
}

/** Who has access: the invite picker for those who may add people, then everyone with their badges. */
function AccessSection({ m, ask }: { m: Members; ask: Ask }) {
  const { t } = useTranslation();
  return (
    <Section title={t('members.access')} count={m.realMembers.length}>
      {m.canManageMembers && (
        <div className="flex gap-2">
          <CustomSelect
            value={m.selectedUserId}
            onChange={(value) => m.setSelectedUserId(String(value))}
            placeholder={t('members.selectUser')}
            options={[
              { value: '', label: t('members.selectUser') },
              ...m.availableUsers.map((u) => ({ value: String(u.id), label: u.username })),
            ]}
            searchable
            size="sm"
            style={{ flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            onClick={() => void m.add()}
            disabled={m.adding || !m.selectedUserId}
            aria-label={t('members.invite')}
            className={ROUND_PRIMARY}
          >
            <UserPlus size={14} strokeWidth={2.2} />
          </button>
        </div>
      )}
      {m.canManageMembers && m.availableUsers.length === 0 && m.allUsers.length > 0 && (
        <p className="font-geist text-[length:calc(11px*var(--fs-scale-caption,1))] text-m-faint">
          {t('members.allHaveAccess')}
        </p>
      )}
      {m.loading && m.realMembers.length === 0 ? (
        <div className="h-[44px] animate-pulse rounded-full bg-[color:var(--m-ic)]" />
      ) : (
        <div className="divide-y divide-m-rowbr">
          {m.realMembers.map((member) => (
            <PersonRow
              key={member.id}
              name={member.username}
              avatarUrl={member.avatar_url ?? null}
              badges={<MemberBadges member={member} m={m} />}
            >
              <MemberActions member={member} m={m} ask={ask} />
            </PersonRow>
          ))}
        </div>
      )}
    </Section>
  );
}

/** A guest's row, or the field its new name is typed into. */
function GuestRow({ guest, m, ask }: { guest: Members['guests'][number]; m: Members; ask: Ask }) {
  const { t } = useTranslation();
  if (m.renamingGuestId === guest.id) {
    return (
      <input
        ref={focusRevealedEditor}
        value={m.renameValue}
        maxLength={50}
        aria-label={t('common.rename')}
        onChange={(e) => m.setRenameValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void m.commitRename(guest.id);
          if (e.key === 'Escape') m.cancelRename();
        }}
        onBlur={() => void m.commitRename(guest.id)}
        className={FIELD_CLS}
      />
    );
  }
  return (
    <PersonRow
      name={guest.username}
      avatarUrl={null}
      badges={
        <span className={`${PILL} bg-[color:var(--m-ic)] text-m-muted`}>
          <UserRound size={9} strokeWidth={2.4} />
          {t('members.guest')}
        </span>
      }
    >
      {m.isCurrentOwner && (
        <>
          <button type="button" aria-label={t('common.rename')} onClick={() => m.startRename(guest)} className={ROUND}>
            <Pencil size={13} strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label={t('members.removeAccess')}
            disabled={m.removingId === guest.id}
            onClick={() => ask({ kind: 'guest', id: guest.id })}
            className={ROUND}
          >
            <Trash2 size={13} strokeWidth={2} />
          </button>
        </>
      )}
    </PersonRow>
  );
}

/** The guests without an account, and for the owner the field that adds one. */
function GuestsSection({ m, ask }: { m: Members; ask: Ask }) {
  const { t } = useTranslation();
  if (!m.isCurrentOwner && m.guests.length === 0) return null;
  return (
    <Section
      title={t('members.guests')}
      count={m.guests.length > 0 ? m.guests.length : undefined}
      hint={t('members.guestsHint')}
    >
      {m.guests.length > 0 && (
        <div className="divide-y divide-m-rowbr">
          {m.guests.map((guest) => (
            <GuestRow key={guest.id} guest={guest} m={m} ask={ask} />
          ))}
        </div>
      )}
      {m.isCurrentOwner && (
        <div className="flex gap-2">
          <input
            value={m.newGuestName}
            maxLength={50}
            placeholder={t('members.guestNamePlaceholder')}
            onChange={(e) => m.setNewGuestName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void m.addGuest();
            }}
            className={FIELD_CLS}
          />
          <button
            type="button"
            onClick={() => void m.addGuest()}
            disabled={m.addingGuest || !m.newGuestName.trim()}
            aria-label={t('members.addGuest')}
            className={ROUND_PRIMARY}
          >
            <Plus size={15} strokeWidth={2.2} />
          </button>
        </div>
      )}
    </Section>
  );
}

/** The trip addons with their switches, for the owner; a pill marks the ones set apart from the instance. */
function AddonsSection({ tripId }: { tripId: number }) {
  const { t } = useTranslation();
  const { rows, loading } = useTripAddonRows(tripId);
  return (
    <Section hint={t('trip.settings.addonsHint')}>
      {loading ? (
        <div className="h-[44px] animate-pulse rounded-full bg-[color:var(--m-ic)]" />
      ) : (
        <div className="divide-y divide-m-rowbr">
          {rows.map((row) => (
            <div key={row.id} className="flex min-h-[44px] items-center gap-[10px]">
              <span
                className={`flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-m-sheetop ${row.enabled ? 'text-m-ink' : 'text-m-faint'}`}
              >
                <row.Icon size={16} strokeWidth={2} />
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span className="min-w-0 truncate text-control font-semibold text-m-ink">{row.name}</span>
                {row.ownChoice && (
                  <span className={`${PILL} bg-[color:var(--m-ic)] text-m-muted`}>{t('trip.addons.thisTripOnly')}</span>
                )}
              </div>
              <MToggle checked={row.enabled} onChange={row.toggle} ariaLabel={row.name} disabled={row.busy} />
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/** The areas the sheet opens into, each a page of its own. */
type Page = 'people' | 'sharing' | 'journal' | 'addons' | 'offline' | 'costs';

/** One row of the sheet's first page: an icon tile, the area's name, what it holds, a chevron. */
function AreaRow({
  icon,
  label,
  value,
  onOpen,
}: {
  icon: ReactNode;
  label: string;
  value?: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" onClick={onOpen} className="flex min-h-12 w-full items-center gap-3 px-2.5 py-2 text-start">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-m-sheetop text-m-ink" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-body font-semibold text-m-ink">{label}</span>
      {value && <span className="flex-none text-caption font-semibold text-m-muted">{value}</span>}
      <ChevronRight size={16} strokeWidth={2} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
    </button>
  );
}

/**
 * The trip's settings on the phone (the Mehr sheet's "Trip settings"). The
 * first page lists the areas, like the phone's own settings, and each opens as
 * a page of its own with a way back: who is on the trip and its guests, the two
 * links, the linked journal, and for the owner the trip's own addons. One list
 * rather than every card at once, so the sheet stays calm as areas are added.
 * The state is useTripShare's and useTripAddonRows', the same the desktop
 * dialog runs on; only the markup and the questions are the phone's.
 */
export default function MTripSettingsSheet({
  open,
  onClose,
  tripId,
  tripTitle,
  trip,
  onEdit,
  onExport,
  onMembersChanged,
  costsMemberCount,
}: MTripSettingsSheetProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const m = useTripMembers({ isOpen: open, tripId, onClose, onMembersChanged });
  const journalVisible = useTripJournalSectionVisible(tripId);
  const costsMode = useCostsMode(trip, costsMemberCount ?? 0, Boolean(costsMemberCount));
  const [question, setQuestion] = useState<Question | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  // Opened again, the sheet starts on its list.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setPage(null);
  }
  const words = questionWords(question, t);

  const answer = () => {
    if (!question) return;
    if (question.kind === 'transfer') void m.transfer(question.id);
    else if (question.kind === 'remove') void m.remove(question.id, question.self);
    else if (question.kind === 'guest') void m.removeGuest(question.id);
    else question.confirm();
    setQuestion(null);
  };

  const pageTitle: Record<Page, string> = {
    people: t('trip.settings.people'),
    sharing: t('trip.settings.sharing'),
    journal: t('trip.journal.title'),
    addons: t('trip.settings.addons'),
    offline: t('settings.tabs.offline'),
    costs: t('trip.tabs.budget'),
  };
  const people = m.realMembers.length + m.guests.length;

  return (
    <>
      <MSheet
        open={open}
        covered={!open}
        onClose={page ? () => setPage(null) : onClose}
        variant="card"
        material="glass"
        form
        ariaLabel={page ? pageTitle[page] : t('trip.settings.title')}
      >
        <FormSheetHeader
          icon={Settings2}
          leading={
            page && (
              <MIconBtn ariaLabel={t('common.back')} onClick={() => setPage(null)} variant="neutral" size={40}>
                <ChevronLeft size={19} className="rtl:rotate-180" aria-hidden />
              </MIconBtn>
            )
          }
          title={page ? pageTitle[page] : t('trip.settings.title')}
          subtitle={tripTitle}
          onClose={onClose}
          closeLabel={t('common.close')}
        />
        <FormSheetBody className="space-y-4">
          {page === null && (
            <nav
              aria-label={t('trip.settings.title')}
              className="flex flex-col divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-1.5"
            >
              {onEdit && (
                <AreaRow icon={<Pencil size={16} strokeWidth={2} />} label={t('dashboard.editTrip')} onOpen={onEdit} />
              )}
              <AreaRow
                icon={<Users size={16} strokeWidth={2} />}
                label={pageTitle.people}
                value={m.loading ? undefined : String(people)}
                onOpen={() => setPage('people')}
              />
              {m.canManageShare && (
                <AreaRow
                  icon={<Link2 size={16} strokeWidth={2} />}
                  label={pageTitle.sharing}
                  onOpen={() => setPage('sharing')}
                />
              )}
              {journalVisible && (
                <AreaRow
                  icon={<LinkedJournalIcon size={16} />}
                  label={pageTitle.journal}
                  onOpen={() => setPage('journal')}
                />
              )}
              {m.isCurrentOwner && (
                <AreaRow
                  icon={<Puzzle size={16} strokeWidth={2} />}
                  label={pageTitle.addons}
                  onOpen={() => setPage('addons')}
                />
              )}
              {costsMode.offered && (
                <AreaRow
                  icon={<Wallet size={16} strokeWidth={2} />}
                  label={pageTitle.costs}
                  onOpen={() => setPage('costs')}
                />
              )}
              <AreaRow
                icon={<CloudDownload size={16} strokeWidth={2} />}
                label={pageTitle.offline}
                onOpen={() => setPage('offline')}
              />
              {onExport && (
                <AreaRow
                  icon={<FileDown size={16} strokeWidth={2} />}
                  label={t('mobileTrip.export')}
                  onOpen={onExport}
                />
              )}
            </nav>
          )}
          {page === 'people' && (
            <>
              <AccessSection m={m} ask={setQuestion} />
              <GuestsSection m={m} ask={setQuestion} />
            </>
          )}
          {page === 'sharing' && m.canManageShare && (
            <>
              <ShareLinkSection tripId={tripId} />
              <InviteLinkSection tripId={tripId} />
            </>
          )}
          {page === 'journal' && (
            <TripJournalLinkSection
              tripId={tripId}
              requestUnlink={(confirm) => setQuestion({ kind: 'unlinkJournal', confirm })}
            />
          )}
          {page === 'addons' && m.isCurrentOwner && <AddonsSection tripId={tripId} />}
          {page === 'costs' && costsMode.offered && (
            <div className="space-y-2 rounded-[14px] bg-m-ic p-3">
              <div className="flex min-h-11 items-center gap-3">
                <span className="min-w-0 flex-1 text-control font-semibold">{t('costs.mode.label')}</span>
                <MToggle
                  checked={costsMode.splitting}
                  onChange={(value) => void costsMode.setSplitting(value)}
                  ariaLabel={t('costs.mode.label')}
                  disabled={costsMode.saving}
                />
              </div>
              <p className="text-caption text-m-muted">
                {costsMode.splitting ? t('costs.mode.hintSplit') : t('costs.mode.hintTotals')}
              </p>
            </div>
          )}
          <MTripOfflinePage
            key={tripId}
            trip={trip}
            open={open && page === 'offline'}
            onOpenSettings={() => {
              onClose();
              void navigate('/settings?tab=offline');
            }}
          />
        </FormSheetBody>
      </MSheet>

      <MConfirmSheet
        open={question != null}
        onClose={() => setQuestion(null)}
        title={words.title ?? words.action}
        message={words.text}
        confirmLabel={words.action}
        cancelLabel={t('common.cancel')}
        danger={question?.kind !== 'transfer'}
        onConfirm={answer}
      />
    </>
  );
}
