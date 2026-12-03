import JSON5 from 'json5';

/**
 * Parse LLM output that is *meant* to be JSON but may not be strict JSON.
 *
 * Cloud providers reached through the OpenAI-compatible endpoint don't all honour
 * `response_format` faithfully — Gemini in particular emits JavaScript-object-literal
 * text: single-quoted strings, unquoted keys, and trailing commas (#1638), e.g.
 *
 *   [ { '@type': 'LodgingReservation', checkinTime: '2026-08-28T00:00:00', price: 146.25, } ]
 *
 * Strict `JSON.parse` throws on all three, so the reservation list came back empty and
 * the UI showed nothing. We try strict JSON first (the common, cheapest path) and fall
 * back to JSON5, which accepts exactly that relaxed superset. Returns `null` on failure.
 *
 * Some models wrap the payload in a JSON code fence, sometimes with prose around it.
 */
export function parseLenientJson(content: string | undefined | null): unknown {
  if (!content) return null;
  const text = content.trim();
  const stripped = text
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return trimKeys(readJson(stripped) ?? readFencedJson(text));
  } catch {
    return null;
  }
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON5.parse(text);
    } catch {
      return null;
    }
  }
}

function readFencedJson(text: string): unknown {
  let open: { length: number; bodyStart: number; isJson: boolean } | undefined;
  for (const match of text.matchAll(/^[ \t]*(`{3,})([^\r\n]*)$/gm)) {
    const [, marker, suffix] = match;
    const info = suffix.trim();
    if (!open) {
      if (info.includes('`')) continue;
      open = {
        length: marker.length,
        bodyStart: match.index + match[0].length,
        isJson: /^(?:json5?)?$/i.test(info),
      };
    } else if (marker.length >= open.length) {
      // Check the whole payload before accepting a closing fence with an inline note.
      if (open.isJson && (!info || /^[ \t]/.test(suffix))) {
        const value = readJson(text.slice(open.bodyStart, match.index).trim());
        if (value !== null) return value;
      }
      if (!info) open = undefined;
    }
  }
  return null;
}

/**
 * The value with whitespace trimmed off every object key, at any depth.
 *
 * Small local models now and then write a key with a stray space, such as
 * `'departureTime ': '2026-10-21T13:30:00'` (#3260). The value is right, but
 * the mappers look the field up by its exact name, so the time never arrived.
 * Every model answer passes through here (a written answer through
 * parseLenientJson, a filled tool call through toReservationList), so the
 * mappers only ever see clean names.
 *
 * A key that was already exact wins over one that only trims to the same
 * name, and between two keys that both had to be trimmed the first one
 * written wins. Values stay as they are, apart from the keys of the objects
 * nested in them.
 */
export function trimKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(trimKeys);
  if (!value || typeof value !== 'object') return value;
  const entries = Object.entries(value as Record<string, unknown>);
  const out: Record<string, unknown> = {};
  const put = (key: string, v: unknown) =>
    // defineProperty, so a key that trims to `__proto__` stays a plain field
    // and never swaps the prototype of the object handed on.
    Object.defineProperty(out, key, { value: trimKeys(v), enumerable: true, writable: true, configurable: true });
  const exact = new Set(entries.map(([key]) => key).filter((key) => key === key.trim()));
  for (const [key, v] of entries) {
    const trimmed = key.trim();
    if (key === trimmed) put(key, v);
    else if (!exact.has(trimmed) && !Object.prototype.hasOwnProperty.call(out, trimmed)) put(trimmed, v);
  }
  return out;
}

/**
 * Whatever a provider handed back, as a list of reservation nodes.
 *
 * The extraction tool declares `reservations` as an array and the call forces
 * that tool, so the answer should already be one. It is not always. Anthropic
 * sometimes serialises its tool input as a JSON-encoded string instead (#1968),
 * in either of two shapes seen in the wild:
 *
 *   "[{\"@type\":\"LodgingReservation\", …}]"      a stringified array
 *   "{\"reservations\":[{…}]}"                      stringified and re-wrapped
 *
 * Whether it happens is up to how the model serialises that particular call, so
 * the same document imported fine one minute and came back empty the next —
 * indistinguishable, to the person waiting, from a document with no booking in
 * it. Nothing was logged, because nothing had failed: the value simply was not
 * an array, and the check that only accepted arrays dropped a good extraction.
 *
 * One unwrap of a string, not a loop: a value that is still not a list after
 * that is genuinely not one, and guessing further would start inventing
 * bookings out of prose.
 *
 * A single reservation answered on its own, with no array and no wrapper around
 * it, is the third shape seen in the wild:
 *
 *   {"@type":"LodgingReservation","reservationNumber":"733", …}
 *
 * A string `@type` is the same gate `kiReservationSchema` applies, so a node that
 * would have been accepted inside an array is accepted alone rather than thrown
 * away without a word (#2375). It is still not guessing: an object without that
 * key stays refused.
 *
 * `rootKey` names the wrapper for a caller that asks for another list than
 * reservations (the receipt read asks for `receipts`).
 */
export function toReservationList(value: unknown, rootKey = 'reservations'): Record<string, unknown>[] {
  const list = (v: unknown): Record<string, unknown>[] | null => {
    if (Array.isArray(v)) return v as Record<string, unknown>[];
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (Array.isArray(o[rootKey])) return o[rootKey] as Record<string, unknown>[];
      if (typeof o['@type'] === 'string') return [v as Record<string, unknown>];
    }
    return null;
  };

  const direct = list(trimKeys(value));
  if (direct) return direct;
  if (typeof value === 'string') return list(parseLenientJson(value)) ?? [];
  return [];
}
