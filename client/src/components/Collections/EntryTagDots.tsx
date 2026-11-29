import type { PlacesLibraryTag } from '@trek/shared';
import React from 'react';
import { Tooltip } from '../shared/Tooltip';

/**
 * The reader's own tags on a row of All places (PLC-21): one dot per tag in its
 * colour behind the name, the names in the tooltip, so the row keeps its two lines.
 */
export default function EntryTagDots({ tags }: { tags: PlacesLibraryTag[] | undefined }): React.ReactElement | null {
  if (!tags?.length) return null;
  return (
    <Tooltip label={tags.map((tag) => tag.name).join(', ')}>
      <span
        className="inline-flex flex-none items-center gap-0.5"
        role="img"
        aria-label={tags.map((tag) => tag.name).join(', ')}
      >
        {tags.slice(0, 4).map((tag) => (
          // The tag's own colour, the one data-driven value of the dot.
          <span key={tag.id} className="h-2 w-2 rounded-full" style={{ background: tag.color || 'var(--accent)' }} />
        ))}
      </span>
    </Tooltip>
  );
}
