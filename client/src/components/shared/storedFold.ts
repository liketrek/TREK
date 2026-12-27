import { useCallback, useState } from 'react';

function readFolded(key: string, byDefault: boolean): boolean {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? byDefault : stored === '1';
  } catch {
    return byDefault;
  }
}

function storeFolded(key: string, folded: boolean): void {
  try {
    localStorage.setItem(key, folded ? '1' : '0');
  } catch {
    // Private mode or blocked storage: the default applies again next time.
  }
}

/** Whether something is folded, remembered in this browser under `key`; `byDefault` until the user chose. */
export function useStoredFold(key: string, byDefault = false) {
  const [folded, setFolded] = useState(() => readFolded(key, byDefault));
  const toggle = useCallback(() => {
    setFolded((value) => {
      storeFolded(key, !value);
      return !value;
    });
  }, [key]);
  return { folded, toggle };
}
