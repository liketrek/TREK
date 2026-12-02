/** A provider may return a structured search result as a title, including truncated JSON. */
export function assistantSourceTitle(title: string): string {
  const trimmed = title.trim();
  const payload = trimmed.replace(/^```(?:json)?\s*/i, '');
  if (/^(?:\{\s*(?:"[^"]*"\s*:|\})|\[\s*(?:\[|\{|"|\]))/.test(payload)) return '';
  return trimmed.slice(0, 200);
}
