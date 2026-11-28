import { getIntlLanguage } from '@trek/shared';
import { ArrowLeft, ChevronRight, MapPin, Star, Trash2, type LucideIcon } from 'lucide-react';
import React from 'react';
import CustomSelect from '../../components/shared/CustomSelect';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  FooterSpacer,
  NEUTRAL_TINT,
  fs,
} from '../../components/shared/DialogShell';
import { EditorField, GRID_2 } from '../../components/shared/dialogParts';
import { countryCodeToFlag } from './atlasModel';
import { bucketMonthTarget, useAtlasCountryActions, type AtlasCountryActionsOptions } from './useAtlasCountryActions';

// Fixed ids rather than useId: the page body stays free of hooks, and there is only one atlas.
const COUNTRY_DIALOG_TITLE = 'atlas-country-dialog-title';
const BUCKET_MONTH_ID = 'atlas-bucket-month';
const BUCKET_YEAR_ID = 'atlas-bucket-year';
/** The footer's destructive answer, filled like ConfirmDialog's. */
const DANGER_BUTTON =
  'inline-flex items-center gap-1.5 rounded-[10px] bg-danger px-4 py-2 font-medium text-white hover:opacity-90'; // theme-lint-disable: white on the danger fill, as ConfirmDialog draws it

export type CountryActionDialogProps = AtlasCountryActionsOptions & {
  language: string;
  executeConfirmAction: () => void | Promise<void>;
  bucketMonth: number;
  setBucketMonth: (m: number) => void;
  bucketYear: number;
  setBucketYear: (y: number) => void;
};

/** The country action popup over useAtlasCountryActions, the logic it shares with the phone sheet. */
export default function CountryActionDialog(props: CountryActionDialogProps): React.ReactElement | null {
  const {
    t,
    language,
    confirmAction,
    setConfirmAction,
    executeConfirmAction,
    bucketMonth,
    setBucketMonth,
    bucketYear,
    setBucketYear,
  } = props;
  const { onWishlist, markCountry, markRegion, unmarkRegion, addBucket, removeBucket } = useAtlasCountryActions(props);
  const addBucketForMonth = () =>
    addBucket(bucketMonthTarget(bucketMonth, bucketYear), () => {
      setBucketMonth(0);
      setBucketYear(0);
    });
  if (!confirmAction) return null;
  return (
    <DialogShell
      onClose={() => setConfirmAction(null)}
      labelledBy={COUNTRY_DIALOG_TITLE}
      width="narrow"
      header={
        <DialogHeader
          tile={
            <span className="grid h-11 w-11 place-items-center">
              {confirmAction.code.length === 2 ? (
                <img
                  src={`https://flagcdn.com/w80/${confirmAction.code.toLowerCase()}.png`}
                  alt={confirmAction.code}
                  className="h-6 w-[34px] rounded-[5px] object-cover ring-1 ring-edge-faint"
                />
              ) : (
                <span className="leading-none" style={fs(26, 'subtitle')}>
                  {countryCodeToFlag(confirmAction.code)}
                </span>
              )}
            </span>
          }
          // The two removals take the danger wash ConfirmDialog asks its destructive questions in.
          tint={
            confirmAction.type === 'unmark' || confirmAction.type === 'unmark-region'
              ? 'var(--danger-soft)'
              : NEUTRAL_TINT
          }
          labelId={COUNTRY_DIALOG_TITLE}
          onClose={() => setConfirmAction(null)}
          title={confirmAction.name}
          sub={confirmAction.countryName || undefined}
        />
      }
      footer={
        <DialogFooter>
          {confirmAction.type === 'bucket' && (
            <DialogButton
              onClick={() =>
                setConfirmAction({ ...confirmAction, type: confirmAction.regionCode ? 'choose-region' : 'choose' })
              }
              icon={<ArrowLeft size={14} strokeWidth={2.2} />}
            >
              {t('common.back')}
            </DialogButton>
          )}
          <FooterSpacer />
          {confirmAction.type !== 'bucket' && (
            <DialogButton onClick={() => setConfirmAction(null)}>{t('common.cancel')}</DialogButton>
          )}
          {confirmAction.type === 'mark' && (
            <DialogButton variant="primary" onClick={executeConfirmAction}>
              {t('atlas.markVisited')}
            </DialogButton>
          )}
          {confirmAction.type === 'unmark' && (
            <button type="button" onClick={executeConfirmAction} className={DANGER_BUTTON} style={fs(13, 'body')}>
              {t('atlas.unmark')}
            </button>
          )}
          {confirmAction.type === 'unmark-region' && (
            <button type="button" onClick={unmarkRegion} className={DANGER_BUTTON} style={fs(13, 'body')}>
              {t('atlas.unmark')}
            </button>
          )}
          {confirmAction.type === 'bucket' && (
            <DialogButton variant="primary" icon={<Star size={14} strokeWidth={2.2} />} onClick={addBucketForMonth}>
              {t('atlas.addToBucket')}
            </DialogButton>
          )}
        </DialogFooter>
      }
    >
      {confirmAction.type === 'choose' && (
        <div className="flex flex-col gap-2">
          <CountryChoice
            icon={MapPin}
            title={t('atlas.markVisited')}
            hint={t('atlas.markVisitedHint')}
            onClick={markCountry}
          />
          <CountryChoice
            icon={Star}
            tone="text-warning"
            title={t('atlas.addToBucket')}
            hint={t('atlas.addToBucketHint')}
            onClick={() => setConfirmAction({ ...confirmAction, type: 'bucket' })}
          />
          {onWishlist && (
            <CountryChoice
              icon={Trash2}
              tone="text-danger"
              title={t('atlas.removeFromBucket')}
              hint={t('atlas.removeFromBucketHint')}
              onClick={removeBucket}
            />
          )}
        </div>
      )}

      {confirmAction.type === 'choose-region' && (
        <div className="flex flex-col gap-2">
          <CountryChoice
            icon={MapPin}
            title={t('atlas.markVisited')}
            hint={t('atlas.markRegionVisitedHint')}
            onClick={() => markRegion()}
          />
          <CountryChoice
            icon={Star}
            tone="text-warning"
            title={t('atlas.addToBucket')}
            hint={t('atlas.addToBucketHint')}
            onClick={() => setConfirmAction({ ...confirmAction, type: 'bucket' })}
          />
        </div>
      )}

      {confirmAction.type === 'unmark' && (
        <p className="m-0 text-content-secondary" style={fs(13.5, 'body')}>
          {t('atlas.confirmUnmark')}
        </p>
      )}

      {confirmAction.type === 'unmark-region' && (
        <p className="m-0 text-content-secondary" style={fs(13.5, 'body')}>
          {t('atlas.confirmUnmarkRegion')}
        </p>
      )}

      {confirmAction.type === 'mark' && (
        <p className="m-0 text-content-secondary" style={fs(13.5, 'body')}>
          {t('atlas.confirmMark')}
        </p>
      )}

      {confirmAction.type === 'bucket' && (
        <>
          <p className="m-0 text-content-secondary" style={fs(13.5, 'body')}>
            {t('atlas.bucketWhen')}
          </p>
          <div className={GRID_2}>
            <EditorField label={t('atlas.month')} htmlFor={BUCKET_MONTH_ID}>
              <CustomSelect
                id={BUCKET_MONTH_ID}
                value={String(bucketMonth)}
                onChange={(v) => setBucketMonth(Number(v))}
                placeholder={t('atlas.month')}
                options={[
                  { value: '0', label: t('common.none') },
                  ...Array.from({ length: 12 }, (_, i) => ({
                    value: String(i + 1),
                    label: new Date(2000, i).toLocaleString(getIntlLanguage(language), { month: 'long' }),
                  })),
                ]}
                size="sm"
              />
            </EditorField>
            <EditorField label={t('atlas.year')} htmlFor={BUCKET_YEAR_ID}>
              <CustomSelect
                id={BUCKET_YEAR_ID}
                value={String(bucketYear)}
                onChange={(v) => setBucketYear(Number(v))}
                placeholder={t('atlas.year')}
                options={[
                  { value: '0', label: t('common.none') },
                  ...Array.from({ length: 20 }, (_, i) => ({
                    value: String(new Date().getFullYear() + i),
                    label: String(new Date().getFullYear() + i),
                  })),
                ]}
                size="sm"
              />
            </EditorField>
          </div>
        </>
      )}
    </DialogShell>
  );
}

/** One answer of the country dialog, built like an export row: icon tile, what it does, and what that means. */
function CountryChoice({
  icon: Icon,
  tone = 'text-content-secondary',
  title,
  hint,
  onClick,
}: {
  icon: LucideIcon;
  /** The icon's colour class. */
  tone?: string;
  title: string;
  hint: string;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-[14px] border border-edge-faint bg-surface-card px-3 py-2.5 text-start transition-colors hover:bg-surface-hover"
    >
      <span
        className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-surface-tertiary transition-colors group-hover:bg-surface-card ${tone}`}
      >
        <Icon size={16} strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-content" style={fs(13.5, 'body')}>
          {title}
        </span>
        <span className="block text-content-muted" style={fs(11.5)}>
          {hint}
        </span>
      </span>
      <ChevronRight
        size={15}
        strokeWidth={2}
        className="flex-none text-content-faint transition-transform group-hover:translate-x-0.5"
      />
    </button>
  );
}
