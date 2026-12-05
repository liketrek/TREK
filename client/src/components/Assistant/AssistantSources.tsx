import type { AssistantSources as Sources } from '@trek/shared';
import { ChevronDown, Globe } from 'lucide-react';
import { useId, useState } from 'react';

import { useTranslation } from '../../i18n';
import { Tooltip } from '../shared/Tooltip';

const INITIAL_COUNT = 3;

/** A page's host without "www.", as the chip names it; the whole address where it does not read as one. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The pages an answer drew on from the provider's web search, under its text:
 * a row of quiet chips with each page's site and title, opening in a new tab.
 * No page's icon is loaded, so showing the sources asks no site for anything.
 */
export default function AssistantSources({ sources }: { sources: Sources['sources'] }) {
  const { t } = useTranslation();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? sources : sources.slice(0, INITIAL_COUNT);
  return (
    <nav aria-label={t('assistant.sources.title')} className="flex flex-col gap-1.5">
      <span className="font-geist text-caption font-bold uppercase tracking-[.08em] text-content-faint">
        {t('assistant.sources.title')}
      </span>
      <ul id={id} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {visible.map(({ url, title }) => {
          const host = hostOf(url);
          const label = title && title !== url ? title : host;
          return (
            <li key={url} className="min-w-0 max-w-full">
              <Tooltip label={label} placement="top">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="flex min-w-0 max-w-[18rem] items-center gap-1.5 rounded-full border border-edge-faint bg-surface-secondary px-2.5 py-1 text-caption no-underline transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Globe size={11} strokeWidth={2.2} aria-hidden="true" className="flex-none text-content-faint" />
                  <bdi className="min-w-0 truncate font-semibold text-content">{label}</bdi>
                  {label !== host && <bdi className="max-w-[35%] shrink-0 truncate text-content-muted">{host}</bdi>}
                </a>
              </Tooltip>
            </li>
          );
        })}
      </ul>
      {sources.length > INITIAL_COUNT && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
          className="inline-flex min-h-7 items-center gap-1 self-start rounded-md px-1.5 text-caption font-medium text-content-muted transition-colors hover:bg-surface-hover hover:text-content focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t(expanded ? 'common.showLess' : 'assistant.sources.more')}
          <ChevronDown size={13} aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
        </button>
      )}
    </nav>
  );
}
