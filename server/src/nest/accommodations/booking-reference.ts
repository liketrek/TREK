/**
 * Whether the text in a stay's Confirmation field reads as a real booking
 * reference. A stay that gets one turns its pending hotel booking confirmed, so
 * the rule errs on the side of "not yet": a wrong miss leaves a booking pending,
 * which the user fixes with one click, while a wrong hit shows a stay as booked
 * that never was.
 *
 * A reference is one code (letters and digits, parts joined by `.`, `/`, `_` or
 * `-`, an optional leading `#`) or groups of digits split by spaces. Free text,
 * punctuation alone and very short or repeated values ("x", "?", "0000") are not.
 * A code with a digit counts. A code made only of letters counts only when it is
 * written in capitals the way reservation systems print them (PNRs, Airbnb codes),
 * so words typed as words ("pending", "Hilton") stay pending. The capitalised
 * words people write while a stay is still open (TBA, NONE, PENDING and the like,
 * in the languages TREK ships) are listed below.
 */

const PLACEHOLDERS = new Set([
  // English
  'asap',
  'check',
  'dummy',
  'example',
  'later',
  'missing',
  'nil',
  'nan',
  'nobooking',
  'noconfirmation',
  'none',
  'noneyet',
  'nope',
  'noref',
  'noreference',
  'notbooked',
  'notbookedyet',
  'notyet',
  'null',
  'open',
  'pending',
  'placeholder',
  'sample',
  'soon',
  'tba',
  'tbc',
  'tbd',
  'tbconfirmed',
  'test',
  'tobeannounced',
  'tobeconfirmed',
  'tobedetermined',
  'todo',
  'unconfirmed',
  'undefined',
  'unknown',
  'waiting',
  // German
  'ausstehend',
  'fehlt',
  'folgt',
  'kein',
  'keine',
  'nichtgebucht',
  'nochnicht',
  'nochoffen',
  'offen',
  'unbekannt',
  // French
  'aucun',
  'aucune',
  'avenir',
  'enattente',
  'inconnu',
  'nonreserve',
  // Spanish and Italian
  'desconocido',
  'inattesa',
  'nessuno',
  'ninguna',
  'ninguno',
  'pendiente',
  'sconosciuto',
  // Dutch
  'geen',
  'nogniet',
  'onbekend',
]);

const CODE = /^#?[\p{L}\p{N}]+(?:[./_-][\p{L}\p{N}]+)*$/u;
const DIGIT_GROUPS = /^#?\p{N}+(?: +\p{N}+)+$/u;

export function looksLikeBookingReference(confirmation: string | null | undefined): boolean {
  const text = confirmation?.trim();
  if (!text) return false;
  if (!CODE.test(text) && !DIGIT_GROUPS.test(text)) return false;

  const compact = text.replace(/[#./_ -]/g, '');
  // Folded for the lookups only, so "NON-RÉSERVÉ" meets "nonreserve".
  const word = compact.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if ([...word].length < 3) return false;
  if (/^(.)\1*$/u.test(word)) return false;
  if (PLACEHOLDERS.has(word)) return false;
  if (/\p{N}/u.test(compact)) return true;
  return /^\p{Lu}+$/u.test(compact);
}
