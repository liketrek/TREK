import { AlertCircle, Wallet } from 'lucide-react';

import { useTranslation } from '../../i18n';
import { Segmented } from '../shared/dialogParts';
import { DialogSection, fs } from '../shared/DialogShell';
import { Tooltip } from '../shared/Tooltip';
import SummaryCard from './CostsSummaryCard';

/** Paid or still to pay, the one thing an expense on a trip of one says about its payer (#3474). */
export function ExpensePaidSection({
  paid,
  onChange,
  className,
}: {
  paid: boolean;
  onChange: (paid: boolean) => void;
  className: string;
}) {
  const { t } = useTranslation();
  return (
    <DialogSection icon={Wallet} label={t('costs.table.byStatus')} className={className}>
      <Segmented<'paid' | 'open'>
        label={t('costs.table.byStatus')}
        value={paid ? 'paid' : 'open'}
        onChange={(status) => onChange(status === 'paid')}
        fill
        options={[
          { value: 'paid', label: t('costs.table.paid') },
          { value: 'open', label: t('costs.stillToPay') },
        ]}
      />
    </DialogSection>
  );
}

/** What is still to pay on a trip of one, beside its total. */
export function StillToPayCard({
  amount,
  count,
  currency,
  locale,
  chipClass,
}: {
  amount: number;
  count: number;
  currency: string;
  locale: string;
  chipClass: string;
}) {
  const { t } = useTranslation();
  return (
    <SummaryCard
      label={t('costs.stillToPay')}
      sub={t('costs.stillToPaySub')}
      amount={amount}
      currency={currency}
      locale={locale}
      icon={<AlertCircle size={18} />}
      tone="unfinished"
      foot={<span className={chipClass}>{t('costs.expensesCount', { count })}</span>}
    />
  );
}

/** The same on the dark total card of a narrow window. */
export function StillToPayLine({ amount }: { amount: string }) {
  const { t } = useTranslation();
  return (
    <div className="mt-3" style={fs(12, 'body')}>
      <span className="opacity-60">{t('costs.stillToPay')}</span> <b className="ms-1 font-semibold">{amount}</b>
    </div>
  );
}

/**
 * Marks an expense nobody paid yet: beside its name, or on the category icon
 * where the row is narrow. A trip of one calls it still to pay, any other
 * unfinished, since the balances wait for it.
 */
export function UnfinishedMark({ tracksPaid, onIcon = false }: { tracksPaid: boolean; onIcon?: boolean }) {
  const { t } = useTranslation();
  const hint = t(tracksPaid ? 'costs.stillToPay' : 'costs.unfinishedHint');
  if (onIcon) {
    return (
      <Tooltip label={hint}>
        <span
          role="img"
          aria-label={hint}
          className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border-2 border-[color:var(--bg-card)] bg-warning font-extrabold leading-none text-[color:var(--bg-card)]"
          style={fs(12, 'body')}
        >
          !
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip label={hint}>
      <span
        role="img"
        aria-label={t(tracksPaid ? 'costs.stillToPay' : 'costs.unfinished')}
        className="grid size-5 shrink-0 place-items-center rounded-full bg-warning-soft text-warning"
      >
        <AlertCircle size={13} strokeWidth={2.2} aria-hidden="true" />
      </span>
    </Tooltip>
  );
}
