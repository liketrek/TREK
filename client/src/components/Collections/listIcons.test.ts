// FE-COMP-LISTICONS-001 to FE-COMP-LISTICONS-002
import { Bookmark, Heart } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LIST_ICON, LIST_ICON_NAMES, listIcon } from './listIcons';

describe('listIcons', () => {
  it('FE-COMP-LISTICONS-001: resolves a known symbol and falls back to the bookmark', () => {
    expect(listIcon('Heart')).toBe(Heart);
    expect(listIcon('NoSuchIcon')).toBe(Bookmark);
    expect(listIcon(null)).toBe(Bookmark);
    expect(LIST_ICON_NAMES[0]).toBe(DEFAULT_LIST_ICON);
  });

  it('FE-COMP-LISTICONS-002: a name of a built-in object member falls back to the bookmark', () => {
    for (const name of ['constructor', '__proto__', 'hasOwnProperty', 'valueOf', 'toString']) {
      expect(listIcon(name)).toBe(Bookmark);
    }
  });
});
