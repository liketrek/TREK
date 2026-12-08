import { CheckCircle2, MinusCircle, Plus, X } from 'lucide-react';
import type { RefCallback } from 'react';
import { useTranslation } from '../../../i18n';
import { DETAIL_SECTION_TITLE } from '../trip/sheets/MTripSheetUi';

type Side = 'pros' | 'cons';
type Verdict = Record<Side, string[]>;
interface Editor {
  setRows: Record<Side, (rows: string[]) => void>;
  addRow: (side: Side, index: number) => void;
  fieldRef: (key: string) => RefCallback<HTMLInputElement>;
}

export default function MJourneyVerdict({ value, editor }: { value: Verdict; editor?: Editor }) {
  const { t } = useTranslation();
  const sides: { key: Side; Icon: typeof CheckCircle2; label: string; placeholder: string; tone: string }[] = [
    {
      key: 'pros',
      Icon: CheckCircle2,
      label: t('journey.editor.pros'),
      placeholder: t('journey.editor.proPlaceholder'),
      tone: 'text-[color:var(--m-st-confirmed)]',
    },
    {
      key: 'cons',
      Icon: MinusCircle,
      label: t('journey.editor.cons'),
      placeholder: t('journey.editor.conPlaceholder'),
      tone: 'text-[color:var(--m-st-danger)]',
    },
  ];
  const visible = editor ? sides : sides.filter((side) => value[side.key].some((row) => row.trim()));
  if (!visible.length) return null;

  return (
    <section className={editor ? 'mt-4' : undefined}>
      <h2 className={`${DETAIL_SECTION_TITLE} mb-2.5`}>{t('journey.editor.prosCons')}</h2>
      <div className="space-y-2.5">
        {visible.map(({ key, Icon, label, placeholder, tone }) => (
          <section key={key} className="rounded-2xl bg-m-ic px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex min-w-0 items-center gap-2 text-control font-semibold text-m-ink">
                <Icon size={17} className={`shrink-0 ${tone}`} aria-hidden />
                {label}
              </h3>
              {editor && (
                <button
                  type="button"
                  aria-label={t('journey.editor.addAnother')}
                  onClick={() => editor.addRow(key, value[key].length - 1)}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-m-sheetop text-m-ink"
                >
                  <Plus size={18} aria-hidden />
                </button>
              )}
            </div>
            {editor ? (
              <div className="mt-2 space-y-1.5 empty:hidden">
                {value[key].map((row, i) => (
                  <div
                    key={i}
                    className="trek-field-focus flex min-h-11 items-center gap-1 rounded-xl border border-m-rowbr bg-m-sheetop ps-3"
                  >
                    <input
                      dir="auto"
                      ref={editor.fieldRef(`${key}-${i}`)}
                      value={row}
                      onChange={(event) =>
                        editor.setRows[key](value[key].map((text, index) => (index === i ? event.target.value : text)))
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          editor.addRow(key, i);
                        }
                      }}
                      aria-label={placeholder}
                      placeholder={placeholder}
                      className="min-h-11 min-w-0 flex-1 bg-transparent text-control text-m-ink outline-none placeholder:text-m-muted"
                    />
                    <button
                      type="button"
                      onClick={() => editor.setRows[key](value[key].filter((_, index) => index !== i))}
                      aria-label={t('common.delete')}
                      className="grid size-11 shrink-0 place-items-center rounded-xl text-m-muted"
                    >
                      <X size={15} aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="mt-1 divide-y divide-m-rowbr">
                {value[key]
                  .filter((row) => row.trim())
                  .map((row, i) => (
                    <li key={i} className="flex items-baseline gap-2 py-2 text-control text-m-ink">
                      <span className={`size-1.5 shrink-0 rounded-full bg-current ${tone}`} aria-hidden />
                      <bdi className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{row}</bdi>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
