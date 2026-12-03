import {
  ChevronDown,
  Ellipsis,
  Footprints,
  MoveRight,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  TramFront,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { deleteBodyKey } from '../../../../components/Planner/bookings/bookingsModel';
import { TransitLineBadge, type TransitLegDisplay } from '../../../../components/Planner/transitDisplay';
import {
  TRANSIT_NOTE_TOOLS,
  transitJourneyFacts,
  useTransitNoteFormatting,
  type TransitJourneyModalProps,
} from '../../../../components/Planner/transitJourneyModel';
import { Segmented } from '../../../../components/shared/dialogParts';
import { useToast } from '../../../../components/shared/Toast';
import { useTranslation } from '../../../../i18n';
import { useSettingsStore } from '../../../../store/settingsStore';
import { useTripStore } from '../../../../store/tripStore';
import { formatTime } from '../../../../utils/formatters';
import MIconBtn from '../../../components/MIconBtn';
import MMenuRow from '../../../components/MMenuRow';
import MSheet from '../../../components/MSheet';
import MConfirmSheet from '../../settings/MConfirmSheet';
import { ITINERARY_TIME_CHIP } from '../MItineraryBookingCard';
import { ActionCircle, DETAIL_SECTION_TITLE } from './MTripSheetUi';
import {
  FIELD_AREA_CLS,
  FIELD_CLS,
  FORM_LABEL_CLS,
  FormSheetBody,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetSection,
} from './PlSheetChrome';

export default function MTransitJourneySheet({
  reservation: res,
  onClose,
  onSave,
  onDelete,
  onChangeRoute,
  onEditDetails,
  canEdit,
}: TransitJourneyModalProps) {
  const { t, locale } = useTranslation();
  const toast = useToast();
  const timeFormat = useSettingsStore((st) => st.settings.time_format) || '24h';
  const budgetItems = useTripStore((st) => st.budgetItems);
  const savedTitle = res.title ?? '';
  const savedNotes = res.notes ?? '';
  const [panel, setPanel] = useState<'edit' | 'actions' | null>(null);
  const [formatOpen, setFormatOpen] = useState(false);
  const [title, setTitle] = useState(savedTitle);
  const [notes, setNotes] = useState(savedNotes);
  const [notesTab, setNotesTab] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { notesRef, applyMd } = useTransitNoteFormatting(notes, setNotes);
  const { dateStr, timeText, legs, statTiles } = transitJourneyFacts(res, t, locale, timeFormat);
  const dirty = title !== savedTitle || notes !== savedNotes;

  const save = async () => {
    if (!title.trim() || saving || !dirty) return;
    setSaving(true);
    try {
      await onSave({ title: title.trim(), notes: notes.trim() || null });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.unknownError'));
    } finally {
      setSaving(false);
    }
  };

  const closeEditor = () => {
    setPanel(null);
  };

  const openEditor = () => {
    setTitle(savedTitle);
    setNotes(savedNotes);
    setFormatOpen(false);
    setNotesTab('write');
    setPanel('edit');
  };

  const deleteJourney = async () => {
    setConfirmDelete(false);
    try {
      await onDelete();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.unknownError'));
    }
  };

  return (
    <>
      <MSheet open onClose={onClose} covered={panel !== null || confirmDelete} ariaLabel={t('transit.journey')}>
        <FormSheetHeader
          icon={TramFront}
          title={t('transit.journey')}
          subtitle={dateStr}
          onClose={onClose}
          closeLabel={t('common.close')}
        />
        <FormSheetBody className="space-y-4">
          <JourneySummary name={savedTitle} time={timeText} facts={statTiles} />
          {legs.length > 0 && (
            <section>
              <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{t('transit.itinerary')}</h3>
              <ol className="m-0 list-none overflow-hidden rounded-[14px] bg-m-ic px-3 py-1">
                {legs.map((leg, index) => (
                  <li key={index} className="border-b border-m-rowbr py-2.5 last:border-0">
                    {leg.mode === 'WALK' ? (
                      <div className="flex items-center gap-2 text-control text-m-muted">
                        <Footprints size={15} aria-hidden className="flex-none" />
                        <span className="min-w-0 flex-1 break-words">
                          {t('transit.walkTo', { name: leg.to?.name || '' })}
                        </span>
                        {leg.duration ? (
                          <span className="flex-none tabular-nums">
                            {t('transit.min', { count: Math.round(leg.duration / 60) })}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <MobileTransitLeg leg={leg} t={t} locale={locale} timeFormat={timeFormat} />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
          {savedNotes.trim() && (
            <FormSheetSection title={t('reservations.notes')}>
              <div className="collab-note-md break-words text-body text-m-ink">
                <Markdown remarkPlugins={[remarkGfm, remarkBreaks]}>{savedNotes}</Markdown>
              </div>
            </FormSheetSection>
          )}
        </FormSheetBody>
        {canEdit && (
          <div className="flex flex-none justify-end gap-2 border-t border-m-rowbr px-[18px] pb-4 pt-3">
            <ActionCircle primary label={t('common.edit')} onClick={openEditor}>
              <Pencil size={17} aria-hidden />
            </ActionCircle>
            {onEditDetails && (
              <ActionCircle label={t('transit.editDetails')} onClick={onEditDetails}>
                <SlidersHorizontal size={17} aria-hidden />
              </ActionCircle>
            )}
            <ActionCircle label={t('mobileTrip.more')} onClick={() => setPanel('actions')}>
              <Ellipsis size={19} aria-hidden />
            </ActionCircle>
          </div>
        )}
      </MSheet>
      <MSheet
        open={panel === 'actions'}
        covered={panel !== 'actions'}
        onClose={() => setPanel(null)}
        ariaLabel={t('mobileTrip.more')}
        wideWidth="compact"
      >
        <FormSheetHeader title={t('mobileTrip.more')} onClose={() => setPanel(null)} closeLabel={t('common.close')} />
        <FormSheetBody>
          <div className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic">
            <MMenuRow label={t('transit.changeRoute')} icon={RefreshCw} onClick={onChangeRoute} />
            <MMenuRow
              label={t('common.delete')}
              icon={Trash2}
              onClick={() => {
                setPanel(null);
                setConfirmDelete(true);
              }}
            />
          </div>
        </FormSheetBody>
      </MSheet>
      <MSheet
        open={panel === 'edit'}
        covered={panel !== 'edit'}
        onClose={closeEditor}
        ariaLabel={t('common.edit')}
        form
        discardGuard={panel === 'edit' ? { title, notes } : undefined}
      >
        <FormSheetHeader icon={Pencil} title={t('common.edit')} onClose={closeEditor} closeLabel={t('common.close')} />
        <FormSheetBody className="space-y-3">
          <FormSheetSection>
            <label className="block space-y-1.5">
              <span className={FORM_LABEL_CLS}>{t('reservations.titleLabel')}</span>
              <input className={FIELD_CLS} value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
          </FormSheetSection>
          <FormSheetSection title={t('reservations.notes')}>
            <Segmented<'write' | 'preview'>
              value={notesTab}
              onChange={setNotesTab}
              label={t('reservations.notes')}
              options={[
                { value: 'write', label: t('common.edit') },
                { value: 'preview', label: t('common.preview') },
              ]}
            />
            {notesTab === 'write' ? (
              <>
                <button
                  type="button"
                  aria-expanded={formatOpen}
                  onClick={() => setFormatOpen((value) => !value)}
                  className="my-1 flex min-h-10 items-center gap-1.5 text-control font-medium text-m-muted"
                >
                  {t('notes.format.toolbar')}
                  <ChevronDown size={15} aria-hidden className={formatOpen ? 'rotate-180' : undefined} />
                </button>
                {formatOpen && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {TRANSIT_NOTE_TOOLS.map(({ Icon, label, action }) => (
                      <MIconBtn
                        key={label}
                        variant="neutral"
                        size={40}
                        ariaLabel={label}
                        onClick={() => applyMd(action)}
                      >
                        <Icon size={16} aria-hidden />
                      </MIconBtn>
                    ))}
                  </div>
                )}
                <textarea
                  ref={notesRef}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={4}
                  aria-label={t('reservations.notes')}
                  placeholder={t('reservations.notesPlaceholder')}
                  className={FIELD_AREA_CLS}
                />
              </>
            ) : (
              <div className="collab-note-md mt-2 min-h-11 break-words rounded-xl bg-m-sheetop px-3 py-2 text-body text-m-ink">
                {notes.trim() ? (
                  <Markdown remarkPlugins={[remarkGfm, remarkBreaks]}>{notes}</Markdown>
                ) : (
                  t('reservations.notesPlaceholder')
                )}
              </div>
            )}
          </FormSheetSection>
        </FormSheetBody>
        <FormSheetFooter
          onCancel={closeEditor}
          cancelLabel={t('common.cancel')}
          cancelDisabled={saving}
          onSubmit={() => {
            void save();
          }}
          submitLabel={t(saving ? 'common.saving' : 'common.save')}
          submitDisabled={saving || !title.trim() || !dirty}
        />
      </MSheet>
      <MConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          void deleteJourney();
        }}
        title={t('reservations.confirm.deleteTitle')}
        message={t(deleteBodyKey(res.id, budgetItems), { name: res.title })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete')}
        danger
      />
    </>
  );
}

const MOBILE_TIME_CHIP = `${ITINERARY_TIME_CHIP} !bg-m-sheetop tabular-nums`;

function JourneySummary({
  name,
  time,
  facts,
}: {
  name: string;
  time: string;
  facts: ReturnType<typeof transitJourneyFacts>['statTiles'];
}) {
  const hasHeading = Boolean(name || time);
  if (!hasHeading && facts.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-[14px] bg-m-ic">
      {hasHeading && (
        <div className="space-y-1 px-3 py-2.5">
          {name && (
            <p dir="auto" className="m-0 break-words text-body font-semibold text-m-ink">
              {name}
            </p>
          )}
          {time && <span className={MOBILE_TIME_CHIP}>{time}</span>}
        </div>
      )}
      {facts.length > 0 && (
        <dl className={`m-0 divide-y divide-m-rowbr px-3 ${hasHeading ? 'border-t border-m-rowbr' : ''}`}>
          {facts.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-3 py-2">
              <dt className="min-w-0 text-control text-m-muted">{label}</dt>
              <dd className="m-0 text-end text-control font-semibold tabular-nums text-m-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function MobileTransitLeg({
  leg,
  t,
  locale,
  timeFormat,
}: {
  leg: TransitLegDisplay;
  t: ReturnType<typeof useTranslation>['t'];
  locale: string;
  timeFormat: string;
}) {
  const stop = (value: TransitLegDisplay['from']) => (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div dir="auto" className="break-words text-body font-semibold text-m-ink">
          {value?.name}
        </div>
        {value?.track && (
          <div className="text-caption text-m-muted">{t('transit.platform', { track: value.track })}</div>
        )}
      </div>
      {value?.time && <span className={MOBILE_TIME_CHIP}>{formatTime(value.time, locale, timeFormat)}</span>}
    </div>
  );
  const facts = [
    leg.duration ? t('transit.min', { count: Math.round(leg.duration / 60) }) : null,
    leg.stops ? t('transit.stops', { count: leg.stops }) : null,
    leg.agency,
  ].filter(Boolean);
  const color = leg.line_color || 'var(--m-muted)';
  return (
    <div className="space-y-2 border-s-2 ps-2.5" style={{ borderInlineStartColor: color }}>
      {stop(leg.from)}
      <div className="space-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <TransitLineBadge
            label={leg.line || leg.mode}
            besideText={Boolean(leg.headsign)}
            wrap
            className="flex-none rounded-md px-2 py-0.5 text-caption font-semibold"
            style={{
              background: leg.line_color || 'var(--m-sheetop)',
              color: leg.line_color ? leg.line_text_color || '#fff' : 'var(--m-ink)',
            }}
          />
          {leg.headsign && (
            <span className="inline-flex min-w-0 items-center gap-1 text-caption text-m-muted">
              <MoveRight size={13} aria-hidden className="flex-none rtl:rotate-180" />
              <span dir="auto" className="min-w-0 break-words">
                {leg.headsign}
              </span>
            </span>
          )}
        </div>
        {facts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {facts.map((fact, index) => (
              <span key={index} className="rounded-md bg-m-sheetop px-1.5 py-0.5 text-caption text-m-muted">
                {fact}
              </span>
            ))}
          </div>
        )}
      </div>
      {stop(leg.to)}
    </div>
  );
}
