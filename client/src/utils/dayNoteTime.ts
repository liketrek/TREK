const START_TIME = /^([01]?\d|2[0-3]):[0-5]\d(?!\d)/u;
const LENGTH_UNIT = /^[ \t]*(?:(h|hrs?|hours?|std|stunden?)|mins?|minutes?|minuten)(?![\p{L}\d])/iu;

/** '1:30 h' or '0:45 min' on the same line is a length, while a clock time such as '20:00 h' stays a start time. */
function isLength(time: string, rest: string): boolean {
  const unit = LENGTH_UNIT.exec(rest);
  return !!unit && (!unit[1] || time.indexOf(':') === 1);
}

/** A day note stores its optional start time at the beginning of its detail field. */
export function splitNoteTime(raw: string | null | undefined): { time: string | null; detail: string } {
  const value = raw ?? '';
  const text = value.trimStart();
  const time = START_TIME.exec(text)?.[0];
  const rest = time ? text.slice(time.length) : '';
  if (!time || isLength(time, rest)) return { time: null, detail: value };
  // A line break keeps Markdown line markers, such as a bullet, in the body.
  const detail = rest.startsWith('\n') ? rest.slice(1) : rest.replace(/^[\s·,;:–—-]+/, '');
  return { time: time.padStart(5, '0'), detail };
}

/** Leave legacy spacing and separators intact until the time or detail is edited. */
export function writeNoteTime(time: string, detail: string, original?: string | null): string {
  const before = splitNoteTime(original);
  if (time === (before.time ?? '') && detail === before.detail) return original ?? '';
  return time && detail ? `${time}\n${detail}` : time || detail;
}
