import { CircleCheck } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import { Tooltip } from '../shared/Tooltip';

/**
 * That the reader has been to a place, behind its name in All places (PLC-10):
 * a green tick, with the number of visits once there are more than one.
 */
export default function VisitedMark({
  count,
  t,
}: {
  count: number | undefined;
  t: TranslationFn;
}): React.ReactElement | null {
  if (!count) return null;
  const label = t('visits.visitedTimes', { count });
  return (
    <Tooltip label={label}>
      <span
        className="inline-flex flex-none items-center gap-0.5 text-caption font-bold text-success"
        role="img"
        aria-label={label}
      >
        <CircleCheck size={13} strokeWidth={2.4} />
        {count > 1 && <span>{count}</span>}
      </span>
    </Tooltip>
  );
}
