/** Remove a standalone reference sentence when the same code has its own field. */
export function withoutRepeatedBookingReference(notes: string, reference: string | undefined): string {
  const code = reference?.trim();
  if (!code) return notes;
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const labels =
    'buchungsnummer|buchungscode|bestätigungsnummer|(?:booking|reservation|confirmation) (?:reference|code|number)|pnr';
  const sentence = new RegExp(
    `(^|[.!?](?=[ \\t])|\\r?\\n)[ \\t]*(?:${labels})(?:[ \\t]*[:#]|[ \\t]+)[ \\t]*#?[ \\t]*${escaped}(?:\\.(?=\\s|$)|(?=\\r?\\n|$))`,
    'giu',
  );
  const stripped = notes.replace(sentence, '$1');
  return stripped === notes ? notes : stripped.trim();
}
