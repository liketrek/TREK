import type { LucideIcon } from 'lucide-react';
import * as LucideIcons from 'lucide-react';

import { legacyLucideIcons } from './legacyLucideIcons';

const icons = Object.create(null) as Record<string, LucideIcon | undefined>;

for (const [name, component] of Object.entries(LucideIcons)) {
  if (/^[A-Z][A-Za-z0-9]*$/.test(name) && name !== 'Icon' && typeof component === 'object' && component !== null) {
    icons[name] = component as LucideIcon;
  }
}

for (const [name, component] of legacyLucideIcons) {
  icons[name] ??= component;
  icons[`Lucide${name}`] ??= component;
  icons[`${name}Icon`] ??= component;
}

export const lucideIconByName: Readonly<typeof icons> = icons;
