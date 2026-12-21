/**
 * The inline references a ChatGPT plan wrote into answers before the server
 * took them out (#3442): a span from U+E200 to U+E201, its kind and arguments
 * split by U+E202. A citation says nothing, the pages show under the answer;
 * an entity reads as its name.
 */

const SPAN = /([^]*)/g;
const MARKS = /[-]/g;

function spanText(body: string): string {
  const [kind, ...args] = body.split('');
  if (kind !== 'entity' || args.length === 0) return '';
  try {
    const value: unknown = JSON.parse(args.join(''));
    return Array.isArray(value) && typeof value[1] === 'string' ? value[1] : '';
  } catch {
    return '';
  }
}

/** A stored answer's text without the references; text without one comes back as it is. */
export function withoutChatgptMarkers(text: string): string {
  if (!/[-]/.test(text)) return text;
  return text.replace(SPAN, (_span, body: string) => spanText(body)).replace(MARKS, '');
}
