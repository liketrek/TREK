import React from 'react';
import { getCategoryIcon } from '../shared/categoryIcons';
import { Tooltip } from '../shared/Tooltip';

/** A place's category as its icon in its colour, in front of the name; the tooltip names it. */
export default function CategoryBadge({
  category,
}: {
  category: { name?: string | null; color?: string | null; icon?: string | null };
}): React.ReactElement {
  const Icon = getCategoryIcon(category.icon ?? undefined);
  return (
    <Tooltip label={category.name ?? ''} placement="top">
      <span
        className="col-lrow-caticon"
        style={{ ['--cat' as string]: category.color || 'var(--accent)' }}
        aria-label={category.name ?? undefined}
        role="img"
      >
        <Icon size={14} strokeWidth={2.2} />
      </span>
    </Tooltip>
  );
}
