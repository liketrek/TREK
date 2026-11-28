import React from 'react';
import DawarichIcon from '../shared/DawarichIcon';

/** Dawarich's mark at an icon's size, round like the symbols beside it. */
export default function DawarichMark({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <span className="flex flex-none overflow-hidden rounded-full" style={{ width: size + 2, height: size + 2 }}>
      <DawarichIcon size={size + 2} />
    </span>
  );
}
