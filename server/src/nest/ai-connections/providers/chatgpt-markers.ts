/**
 * The inline references a ChatGPT plan writes into its answer text: a span
 * that opens with U+E200, names its kind, separates its arguments with U+E202
 * and closes with U+E201, such as `cite` + `turn0search5` after a web search
 * (#3442). The pages it points at come as URL annotations already and show
 * under the answer, so a `cite` and every other kind say nothing in the text;
 * an `entity` (["restaurant", "Time Out Market", "food hall"]) reads as its
 * name.
 */

const OPEN = '';
const CLOSE = '';
const SEPARATOR = '';
const MARKS = /[-]/g;
/** How a held span starts when it is a reference: the open mark, then a kind such as `cite` or `entity`. */
const REFERENCE_START = /^[a-z_]*(|$)/;

/** A span still open after this many characters is no reference: it goes out without its marks. */
const MAX_SPAN = 2000;

function spanText(body: string): string {
  const [kind, ...args] = body.split(SEPARATOR);
  if (kind !== 'entity' || args.length === 0) return '';
  try {
    const value: unknown = JSON.parse(args.join(SEPARATOR));
    return Array.isArray(value) && typeof value[1] === 'string' ? value[1] : '';
  } catch {
    return '';
  }
}

/** Removes the references from text as it streams; a span split between deltas waits for its end. */
export class ChatgptMarkerFilter {
  private held = '';

  /** The text of this delta that can go out now. */
  push(delta: string): string {
    let rest = this.held + delta;
    this.held = '';
    let out = '';
    while (rest) {
      const open = rest.indexOf(OPEN);
      if (open < 0) {
        out += rest;
        break;
      }
      out += rest.slice(0, open);
      const close = rest.indexOf(CLOSE, open);
      if (close < 0) {
        if (rest.length - open > MAX_SPAN) out += rest.slice(open);
        else this.held = rest.slice(open);
        break;
      }
      out += spanText(rest.slice(open + 1, close));
      rest = rest.slice(close + 1);
    }
    return out.replace(MARKS, '');
  }

  /**
   * What is left once the answer ends: a reference cut off before its close
   * says nothing, other text that only opened like one goes out without its marks.
   */
  flush(): string {
    const rest = this.held;
    this.held = '';
    return REFERENCE_START.test(rest) ? '' : rest.replace(MARKS, '');
  }
}
