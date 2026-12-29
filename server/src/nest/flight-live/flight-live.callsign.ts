import { logWarn } from '../audit/audit-log.logger';

import fs from 'node:fs';
import path from 'node:path';

/**
 * From the flight number a traveller booked to the callsign the aircraft
 * transmits: "LH 716", "LH0716" and "lh716" all fly as DLH716.
 *
 * The IATA to ICAO table is server/assets/airlines-icao.json, built by
 * scripts/build-airlines.mjs from the VRS standing data (CC0); where IATA hands
 * one code to several airlines the one with the most recorded routes wins (the
 * script says why). Read once and kept, like the airports.
 */

let table: ReadonlyMap<string, string> | null = null;

/** The IATA airline code to ICAO callsign prefix table, empty when the asset is missing. */
export function airlineTable(): ReadonlyMap<string, string> {
  if (table) return table;
  const file = path.join(__dirname, '..', '..', '..', 'assets', 'airlines-icao.json');
  if (!fs.existsSync(file)) {
    logWarn('[flight-live] airlines-icao.json missing: run `node scripts/build-airlines.mjs`');
    table = new Map();
    return table;
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  table = new Map(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  return table;
}

const ICAO_FORM = /^([A-Z]{3})(\d{1,4}[A-Z]?)$/;
/** Two characters with at least one letter, then the number: LH716, U21234, 4U9520. */
const IATA_FORM = /^([A-Z][A-Z0-9]|[0-9][A-Z])(\d{1,4}[A-Z]?)$/;
const NUMBER_ONLY = /^(\d{1,4}[A-Z]?)$/;

/** "0716" -> "716", "0007A" -> "7A", "0" stays "0". */
function trimNumber(number: string): string {
  return number.replace(/^0+(?=\d)/, '');
}

/** The ICAO prefix an airline field names, when it is a code at all ("LH", "DLH"); a name is not looked up. */
function prefixOfAirline(airline: string, airlines: ReadonlyMap<string, string>): string | null {
  const code = airline.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) return code;
  if (/^(?:[A-Z][A-Z0-9]|[0-9][A-Z])$/.test(code)) return airlines.get(code) ?? null;
  return null;
}

let names: ReadonlyMap<string, string> | null = null;

/**
 * The name of each airline the table maps to (ICAO prefix to name, "TOM" -> "TUI Airways"),
 * from server/assets/airlines-icao-names.json beside the table; empty when that is missing.
 */
export function airlineNames(): ReadonlyMap<string, string> {
  if (names) return names;
  const file = path.join(__dirname, '..', '..', '..', 'assets', 'airlines-icao-names.json');
  if (!fs.existsSync(file)) {
    logWarn('[flight-live] airlines-icao-names.json missing: run `node scripts/build-airlines.mjs`');
    names = new Map();
    return names;
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  names = new Map(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  return names;
}

/** The words of an airline name in capitals: "TUI fly Belgium" -> TUI, FLY, BELGIUM. */
function wordsOf(name: string | undefined): string[] {
  return name ? name.toUpperCase().split(/[^A-Z0-9]+/) : [];
}

/** Airlines with an ICAO code of their own whose flights use the parent's callsign: KLM Cityhopper flies as KLM. */
const FLIES_AS_PARENT: ReadonlySet<string> = new Set(['KLC']);

/**
 * The operating airline the airline field names by its ICAO code ("TAM"), when the
 * booked IATA code's own airline in the table is another one.
 *
 * The field is free text and often a brand name, and a brand can spell like the
 * ICAO code of a sister airline: "TUI" on a BY booking is TUI Airways (TOM), not
 * TUIfly, and "SKY" on H2 is Sky Airline (SKU), not Skymark. So the field is not
 * taken when it is a word of the name of the airline the table already picks. It
 * has to be an ICAO code some airline in the table flies under, written in
 * capitals or a word of that airline's own name ("tam": TAM Brazilian Airlines),
 * so that a name like "Air" or "One" stays a name.
 */
function operatorOfAirline(
  airline: string,
  tablePrefix: string | undefined,
  airlineNamesByPrefix: ReadonlyMap<string, string>,
): string | null {
  const written = airline.trim();
  const code = written.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || code === tablePrefix || FLIES_AS_PARENT.has(code)) return null;
  const operatorName = airlineNamesByPrefix.get(code);
  if (operatorName === undefined) return null;
  if (written !== code && !wordsOf(operatorName).includes(code)) return null;
  if (tablePrefix !== undefined) {
    const tableName = airlineNamesByPrefix.get(tablePrefix);
    // Without the table airline's name a brand cannot be told from a code, so the table stays.
    if (tableName === undefined || wordsOf(tableName).includes(code)) return null;
  }
  return code;
}

/**
 * The ICAO callsign of a booked flight, or null when it cannot be told.
 *
 * A number already in ICAO form (three letters and digits) is taken as it is.
 * A number without an airline code borrows one from `airline` when that holds
 * a code. A number with an IATA code flies under the operating airline when
 * `airline` names it by its ICAO code (see operatorOfAirline): LATAM sells LA 3001
 * that TAM flies as TAM3001, and the table holds only LAN for LA. Spaces and dashes
 * are dropped and leading zeros of the number go, as the transponder sends them.
 */
export function toCallsign(
  flightNumber: string | null | undefined,
  airline?: string | null,
  airlines: ReadonlyMap<string, string> = airlineTable(),
  airlineNamesByPrefix: ReadonlyMap<string, string> = airlineNames(),
): string | null {
  if (typeof flightNumber !== 'string') return null;
  const compact = flightNumber.toUpperCase().replace(/[\s-]/g, '');
  if (!compact) return null;
  const icao = ICAO_FORM.exec(compact);
  if (icao) return icao[1] + trimNumber(icao[2]);
  const iata = IATA_FORM.exec(compact);
  if (iata) {
    const tablePrefix = airlines.get(iata[1]);
    const operator = typeof airline === 'string' ? operatorOfAirline(airline, tablePrefix, airlineNamesByPrefix) : null;
    const prefix = operator ?? tablePrefix;
    return prefix ? prefix + trimNumber(iata[2]) : null;
  }
  const bare = NUMBER_ONLY.exec(compact);
  if (bare && typeof airline === 'string') {
    const prefix = prefixOfAirline(airline, airlines);
    return prefix ? prefix + trimNumber(bare[1]) : null;
  }
  return null;
}
