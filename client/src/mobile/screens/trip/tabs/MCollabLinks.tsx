import { collabLinkCreateRequestSchema, type CollabLink } from '@trek/shared';
import { ArrowUpRight, Link2, Loader2, MoreHorizontal, Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { collabLinkHost, useCollabLinks } from '../../../../components/Collab/useCollabLinks';
import type { LinkFields } from '../../../../repo/collabLinkRepo';
import { safeExternalHref } from '../../../../utils/safeUrl';
import MContextMenu from '../../../components/MContextMenu';
import MDancingTrek from '../../../components/MDancingTrek';
import MIconBtn from '../../../components/MIconBtn';
import MSheet from '../../../components/MSheet';
import MConfirmSheet from '../../settings/MConfirmSheet';
import type { TripPlanner } from '../MTripShell';
import { PrimaryPill } from '../MTripShellParts';
import { SHEET_PRIMARY, SHEET_SECONDARY } from '../sheets/MTripSheetUi';
import {
  FIELD_CLS,
  FORM_LABEL_CLS,
  FormSheetBody,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetSection,
} from '../sheets/PlSheetChrome';
import { TabScroller } from './tabChrome';

const LINK_CONTENT = 'flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2';

export default function MCollabLinks({ planner }: { planner: TripPlanner }) {
  const { t, tripId } = planner;
  const canEdit = planner.can('collab_edit', planner.trip);
  const { links, status, retry, save, toggle, remove } = useCollabLinks(tripId);
  const [editor, setEditor] = useState<CollabLink | 'new' | null>(null);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const menuLink = links.find((link) => link.id === menuId);

  const add = canEdit && <PrimaryPill label={t('collab.links.add')} onClick={() => setEditor('new')} />;

  return (
    <TabScroller>
      {links.length > 0 ? (
        <div className="space-y-3">
          <ul className="divide-y divide-m-rowbr rounded-[14px] border border-m-rowbr bg-m-sheetop px-3">
            {links.map((link) => {
              const href = safeExternalHref(link.url);
              const content = (
                <>
                  <span
                    className="grid size-9 flex-none place-items-center rounded-lg bg-m-ic text-m-muted"
                    aria-hidden
                  >
                    <Link2 size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block break-words text-control font-semibold">
                      {link.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-m-muted">
                      {!!link.pinned && <Pin size={12} aria-label={t('collab.links.unpin')} />}
                      <span className="break-all">{collabLinkHost(href ?? link.url)}</span>
                    </span>
                  </span>
                  {href && <ArrowUpRight size={15} className="flex-none text-m-muted rtl:-scale-x-100" aria-hidden />}
                </>
              );
              return (
                <li key={link.id} className="flex min-w-0 items-center gap-2">
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CONTENT}>
                      {content}
                    </a>
                  ) : (
                    <div className={LINK_CONTENT}>{content}</div>
                  )}
                  {canEdit && (
                    <MIconBtn
                      variant="neutral"
                      size={40}
                      ariaLabel={`${t('files.menu')} (${link.title})`}
                      ariaHaspopup="dialog"
                      onClick={() => setMenuId(link.id)}
                    >
                      <MoreHorizontal size={19} aria-hidden />
                    </MIconBtn>
                  )}
                </li>
              );
            })}
          </ul>
          {canEdit && (
            <button
              type="button"
              className={`${SHEET_PRIMARY} h-auto min-h-11 w-full justify-center py-2`}
              onClick={() => setEditor('new')}
            >
              <Plus size={16} className="shrink-0" aria-hidden /> {t('collab.links.add')}
            </button>
          )}
        </div>
      ) : (
        status === 'ready' && (
          <div className="flex min-h-full flex-1 flex-col items-center justify-center px-8 py-10 text-center">
            <MDancingTrek scene="links" className="mb-2" />
            <p className="text-body font-medium text-m-muted">{t('collab.links.empty')}</p>
            {add && <div className="mt-4 max-w-full">{add}</div>}
          </div>
        )
      )}
      {status === 'loading' && (
        <p role="status" className="flex min-h-12 items-center justify-center gap-2 text-control text-m-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden />
          {t('common.loading')}
        </p>
      )}
      {status === 'error' && (
        <div className="flex justify-center">
          <button type="button" onClick={retry} className={SHEET_SECONDARY}>
            {t('common.errorRetry')}
          </button>
        </div>
      )}

      {canEdit && menuLink && (
        <MContextMenu
          open
          title={menuLink.title}
          icon={Link2}
          onClose={() => setMenuId(null)}
          actions={[
            {
              key: 'edit',
              label: t('collab.links.edit'),
              icon: <Pencil size={16} />,
              onClick: () => setEditor(menuLink),
            },
            {
              key: 'pin',
              label: t(menuLink.pinned ? 'collab.links.unpin' : 'collab.links.pin'),
              icon: menuLink.pinned ? <PinOff size={16} /> : <Pin size={16} />,
              onClick: () => {
                void toggle(menuLink);
              },
            },
            {
              key: 'delete',
              label: t('collab.links.delete'),
              icon: <Trash2 size={16} />,
              onClick: () => setDeleteId(menuLink.id),
            },
          ]}
        />
      )}
      {canEdit && editor && (
        <LinkEditor
          key={editor === 'new' ? editor : editor.id}
          link={editor === 'new' ? undefined : editor}
          t={t}
          onClose={() => setEditor(null)}
          onSave={(data) => save(data, editor === 'new' ? undefined : editor.id)}
        />
      )}
      <MConfirmSheet
        open={canEdit && deleteId != null}
        onClose={() => setDeleteId(null)}
        title={t('collab.links.confirmDeleteTitle')}
        message={t('collab.links.confirmDeleteBody')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => {
          if (deleteId != null) void remove(deleteId);
          setDeleteId(null);
        }}
      />
    </TabScroller>
  );
}

function LinkEditor({
  link,
  t,
  onClose,
  onSave,
}: {
  link?: CollabLink;
  t: TripPlanner['t'];
  onClose: () => void;
  onSave: (fields: LinkFields) => Promise<void>;
}) {
  const id = useId();
  const [title, setTitle] = useState(link?.title ?? '');
  const [url, setUrl] = useState(link?.url ?? '');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const valid = collabLinkCreateRequestSchema.safeParse({ title, url: safeExternalHref(url) });
  const heading = t(link ? 'collab.links.edit' : 'collab.links.add');
  const close = () => {
    if (!saving.current) onClose();
  };

  const submit = async () => {
    if (!valid.success || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await onSave(valid.data);
      onClose();
    } catch {
      // The data hook reports the failure and the draft stays in this form.
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <MSheet open onClose={close} variant="card" form ariaLabel={heading} discardGuard={{ title, url }}>
      <FormSheetHeader icon={Link2} title={heading} onClose={close} closeLabel={t('common.close')} />
      <FormSheetBody>
        <FormSheetSection>
          <div className="space-y-3">
            <label htmlFor={`${id}-title`} className="block space-y-2">
              <span className={FORM_LABEL_CLS}>{t('collab.links.titlePlaceholder')}</span>
              <input
                id={`${id}-title`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={FIELD_CLS}
                disabled={busy}
                dir="auto"
              />
            </label>
            <label htmlFor={`${id}-url`} className="block space-y-2">
              <span className={FORM_LABEL_CLS}>{t('reservations.urlLabel')}</span>
              <input
                id={`${id}-url`}
                type="url"
                inputMode="url"
                dir="ltr"
                autoCapitalize="none"
                spellCheck={false}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder={t('collab.links.urlPlaceholder')}
                className={FIELD_CLS}
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void submit();
                }}
              />
            </label>
          </div>
        </FormSheetSection>
      </FormSheetBody>
      <FormSheetFooter
        onCancel={close}
        cancelLabel={t('common.cancel')}
        cancelDisabled={busy}
        onSubmit={() => void submit()}
        submitLabel={t(busy ? 'common.saving' : 'collab.links.save')}
        submitDisabled={busy || !valid.success}
      />
    </MSheet>
  );
}
