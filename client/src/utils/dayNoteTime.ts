/** A day note stores its optional start time at the beginning of its detail field. */
export function splitNoteTime(raw: string | null | undefined): { time: string | null; detail: string } {
  const value = raw ?? '';
  const text = value.trimStart();
  const time = text.match(/^([01]?\d|2[0-3]):[0-5]\d(?!\d)/)?.[0];
  if (!time) return { time: null, detail: value };
  const rest = text.slice(time.length);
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
