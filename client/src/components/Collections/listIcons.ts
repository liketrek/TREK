import {
  Baby,
  Bed,
  Bike,
  Bookmark,
  Camera,
  Coffee,
  Flag,
  Gift,
  Heart,
  Landmark,
  type LucideIcon,
  MapPin,
  Mountain,
  Music,
  Palette,
  PawPrint,
  Plane,
  ShoppingBag,
  Snowflake,
  Star,
  Sun,
  TreePine,
  Utensils,
  Waves,
  Wine,
} from 'lucide-react';

/**
 * The symbols a list can wear (the column has always been there, holding "Bookmark").
 * A small curated set rather than every Lucide icon: a list is told apart at a glance,
 * and two dozen symbols are enough for food, nature, culture, nights out and stays.
 */
export const LIST_ICONS: Record<string, LucideIcon> = {
  Bookmark,
  Heart,
  Star,
  Utensils,
  Coffee,
  Wine,
  Landmark,
  Palette,
  Music,
  Camera,
  Mountain,
  TreePine,
  Waves,
  Sun,
  Snowflake,
  Bike,
  Bed,
  Plane,
  ShoppingBag,
  Gift,
  Baby,
  PawPrint,
  Flag,
  MapPin,
};

export const LIST_ICON_NAMES = Object.keys(LIST_ICONS);
export const DEFAULT_LIST_ICON = 'Bookmark';

/** The symbol of a list; one this build does not know falls back to the bookmark. */
export function listIcon(name: string | null | undefined): LucideIcon {
  return (name && Object.prototype.hasOwnProperty.call(LIST_ICONS, name) && LIST_ICONS[name]) || Bookmark;
}
