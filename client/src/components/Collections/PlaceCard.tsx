import type { LucideIcon } from 'lucide-react';
import React, { createElement } from 'react';

/**
 * One group of the place view (tags, visits, notes, tours, pictures, changes),
 * built like TREK's settings card but in the Places palette: a head band with the
 * icon tile, the title, how many it holds and its action, and the body below.
 */
export default function PlaceCard({
  icon,
  title,
  count,
  action,
  rows = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Shown as a badge beside the title when above zero. */
  count?: number;
  action?: React.ReactNode;
  /** The children are rows of one block, divided by lines, the way a settings card lists its rows. */
  rows?: boolean;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="place-card" aria-label={title}>
      <header className="place-card-head">
        <span className="place-card-ico" aria-hidden="true">
          {createElement(icon, { size: 16 })}
        </span>
        <h3 className="place-card-title">{title}</h3>
        {!!count && <span className="place-card-count">{count}</span>}
        {action && <span className="ms-auto flex items-center gap-1">{action}</span>}
      </header>
      {children != null && (
        <div className="place-card-body">{rows ? <div className="place-rows">{children}</div> : children}</div>
      )}
    </section>
  );
}
