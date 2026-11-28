import type { BadgeTier } from '@trek/shared';

/** The two tones of each tier's metal, light and deep; medal paint, not UI surfaces. */
export const TIERS: Record<BadgeTier, [string, string]> = {
  bronze: ['#f5b06b', '#a55a1e'], // theme-lint-disable: medal metal
  silver: ['#eef2f7', '#8a97ab'], // theme-lint-disable: medal metal
  gold: ['#fde68a', '#c98a0e'], // theme-lint-disable: medal metal
  aurora: ['#5eead4', '#a78bfa'], // theme-lint-disable: medal metal
};
