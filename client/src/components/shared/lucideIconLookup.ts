import type { LucideIcon } from 'lucide-react';
import * as LucideIcons from 'lucide-react';

import { legacyLucideIcons } from './legacyLucideIcons';

const icons = Object.create(null) as Record<string, LucideIcon | undefined>;
const forwardRef = Symbol.for('react.forward_ref');

for (const [name, component] of Object.entries<unknown>(LucideIcons)) {
  if (
    /^[A-Z][A-Za-z0-9]*$/.test(name) &&
    name !== 'Icon' &&
    typeof component === 'object' &&
    component !== null &&
    '$$typeof' in component &&
    component.$$typeof === forwardRef
  ) {
    icons[name] = component as LucideIcon;
  }
}

for (const [name, component] of legacyLucideIcons) {
  icons[name] ??= component;
  icons[`Lucide${name}`] ??= component;
  icons[`${name}Icon`] ??= component;
}

export const lucideIconByName: Readonly<typeof icons> = icons;
