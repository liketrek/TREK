/**
 * Markdown formatting taken off a text, for a preview of it in one line: a
 * journal entry's story on a card. Handles bold, italic, headings, links,
 * images, blockquotes, code, lists and rules. Shared, so the server's chat
 * cards and the client strip a story the same way.
 */
export function stripMarkdown(md: string): string {
  const withoutImages = md
    .replace(/^#{1,6}\s+/gm, '') // headings
    // the alt text is a run that cannot contain "](", so it ends on the first one
    // instead of being retried against every later "](". Same matches, no backtracking
    .replace(/!\[(?:(?!\]\().)*\]\(.*?\)/g, ''); // images

  return replaceInlineMarkdownLinks(withoutImages, (label) => label)
    .replace(/(`{3}[\s\S]*?`{3})/g, '') // code blocks
    .replace(/`([^`]+)`/g, '$1') // inline code
    .replace(/\*\*(.+?)\*\*/g, '$1') // bold **
    .replace(/__(.+?)__/g, '$1') // bold __
    .replace(/\*(.+?)\*/g, '$1') // italic *
    .replace(/_(.+?)_/g, '$1') // italic _
    .replace(/~~(.+?)~~/g, '$1') // strikethrough
    .replace(/^>\s?/gm, '') // blockquotes
    .replace(/^[-*+]\s+/gm, '') // unordered lists
    .replace(/^\d+\.\s+/gm, '') // ordered lists
    .replace(/^---+$/gm, '') // horizontal rules
    .replace(/\n{2,}/g, ' ') // collapse multiple newlines
    .replace(/\n/g, ' ') // remaining newlines → spaces
    .trim();
}

/**
 * `.` matches every character except a line terminator, which is exactly the set a link
 * target could be built from back when this was `.*?`. Testing a single character against
 * it spells that out without hand-listing \n, \r and the two Unicode separators.
 */
const notALineTerminator = /./;

/**
 * Replace `[label](target)` with its label, exactly as `/\[([^\]]*)\]\(.*?\)/g` did.
 *
 * Written as a scan rather than a regex because that pattern backtracks: `[^\]]` matches
 * `[` too, so on a run of `[` with no `]` after it the engine retries the whole
 * label-and-target scan from every one of them and reads to the end each time. Measured
 * on 32k of `[x`: 300ms, quadrupling with every doubling. The subject is a journal
 * entry's story text, which any contributor to the journal can write and every reader's
 * browser then renders a preview of.
 *
 * The semantics are the regex's, quirks included:
 *  - the label runs to the FIRST `]` and may itself contain `[`, so `[a[b](c)` keeps
 *    `a[b`; narrowing the label to `[^[\]]` would have been a behaviour change;
 *  - the label may be empty, since `[^\]]*` is zero-or-more, so `[](c)` is a link;
 *  - `(` has to sit directly after that `]`;
 *  - the target ends at the first `)`, and `.` cannot cross a line terminator, so a `(`
 *    whose first `)` only turns up on a later line is not a link at all.
 */
export function replaceInlineMarkdownLinks(
  input: string,
  replace: (label: string, target: string, original: string, offset: number) => string,
  multilineTargets = false,
): string {
  let out = '';
  let cursor = 0; // everything before this has already been copied into `out`
  let search = 0; // where the next `[` is looked for
  // First `)`-or-line-terminator at or after the target we last examined. Targets are
  // examined left to right, so this only ever moves forward, which is what stops a
  // document full of `[a](` from being re-read once per candidate.
  let stop = 0;

  for (;;) {
    const open = input.indexOf('[', search);
    if (open === -1) break;

    const close = input.indexOf(']', open + 1);
    // No `]` left anywhere: neither this `[` nor any after it can match. Rediscovering
    // that from every `[` in turn is what the regex spent quadratic time on.
    if (close === -1) break;

    // Every `[` between `open` and `close` has that same first `]`, so the verdict on
    // what follows it is the verdict for all of them: skip the lot when it fails.
    if (input[close + 1] !== '(') {
      search = close + 1;
      continue;
    }

    if (stop < close + 2) stop = close + 2;
    while (
      stop < input.length &&
      input[stop] !== ')' &&
      (multilineTargets || notALineTerminator.test(input.charAt(stop)))
    )
      stop++;
    if (input[stop] !== ')') {
      search = close + 1;
      continue;
    }

    out +=
      input.slice(cursor, open) +
      replace(input.slice(open + 1, close), input.slice(close + 2, stop), input.slice(open, stop + 1), open);
    cursor = stop + 1;
    search = stop + 1;
  }

  return out + input.slice(cursor);
}

/** Separate words on either side of markup when building a plain text preview. */
export function stripPreviewTags(input: string, allowEmpty = true): string {
  const parts: string[] = [];
  let cursor = 0;
  for (let open = input.indexOf('<'); open !== -1; open = input.indexOf('<', cursor)) {
    const close = input.indexOf('>', open + 1);
    if (close === -1) break;
    parts.push(input.slice(cursor, allowEmpty || close > open + 1 ? open : close + 1));
    if (allowEmpty || close > open + 1) parts.push(' ');
    cursor = close + 1;
  }
  parts.push(input.slice(cursor));
  return parts.join('');
}
