import { expect } from 'vitest';

/**
 * Style assertions that hold on every jsdom version.
 *
 * jsdom 31 serializes inline styles the way a browser does (colours as rgb(), lengths
 * with their unit, url("...") quoted, a cleared `background: transparent` read back as
 * `none`), where jsdom 29 handed back whatever string the component wrote. A test that
 * pins the spelling would pin the engine, not the component, so both sides go through
 * the same canonical form before they are compared.
 */

const hex = (n: string) => Number(n).toString(16).padStart(2, '0');

/** One canonical spelling of a CSS value, for comparing what a component wrote with what the DOM reports. */
export function cssNorm(value: string): string {
  return value
    .replace(
      /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?![0-9a-f])/gi,
      (_m, r: string, g: string, b: string, a: string) =>
        `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${Number((parseInt(a, 16) / 255).toFixed(2))})`
    )
    .replace(
      /rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/g,
      (_m, r: string, g: string, b: string) => `#${hex(r)}${hex(g)}${hex(b)}`
    )
    .replace(/(\d)\.0+(px|mm|em|rem)\b/g, '$1$2')
    .replace(/(?<![\w.#-])0(?:\.0+)?(?:px|mm|em|rem)\b/g, '0')
    .replace(/translate\(([^,()]+), 0\)/g, 'translate($1)')
    .replace(/url\("([^"]*)"\)/g, 'url($1)')
    .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');
}

const kebab = (prop: string) => prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** An element's inline style declaration, canonicalised; the kebab-case property name is accepted too. */
export function inlineStyle(el: Element, prop: string): string {
  return cssNorm((el as HTMLElement).style.getPropertyValue(kebab(prop)));
}

/**
 * The inline `background` of an element. A background reset to `transparent` is reported
 * as `none` by jsdom 31, which a browser would call transparent, so the two are one value.
 */
export function backgroundOf(el: Element): string {
  const value = cssNorm((el as HTMLElement).style.background);
  return value === 'none' ? 'transparent' : value;
}

/**
 * Asserts inline style declarations, not the computed style: jsdom 31 resolves
 * getComputedStyle like a browser, so a `var(--x)` that nothing defines in a test never
 * reaches it, and `toHaveStyle({ color: 'var(--accent)' })` has nothing left to compare.
 */
export function expectInlineStyle(el: Element | null | undefined, expected: Record<string, string>): void {
  if (!el) throw new Error('expectInlineStyle: no element to read the style from');
  const actual: Record<string, string> = {};
  for (const prop of Object.keys(expected)) actual[prop] = inlineStyle(el, prop);
  const wanted: Record<string, string> = {};
  for (const [prop, value] of Object.entries(expected)) wanted[prop] = cssNorm(value);
  expect(actual).toEqual(wanted);
}
