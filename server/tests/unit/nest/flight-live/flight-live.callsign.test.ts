/**
 * From a booked flight number to the callsign an aircraft transmits: the
 * spellings a traveller types, the ICAO form taken as it is, an airline code
 * borrowed from the airline field, and what cannot be told.
 */
import { airlineNames, airlineTable, toCallsign } from '../../../../src/nest/flight-live/flight-live.callsign';

import { describe, expect, it } from 'vitest';

const TABLE = new Map([
  ['LH', 'DLH'],
  ['U2', 'EZY'],
  ['4U', 'GWI'],
  ['LA', 'LAN'],
  ['JJ', 'TAM'],
  ['H2', 'SKU'],
  ['BC', 'SKY'],
  ['BY', 'TOM'],
  ['X3', 'TUI'],
  ['TB', 'JAF'],
]);

const NAMES = new Map([
  ['DLH', 'Lufthansa'],
  ['EZY', 'easyJet'],
  ['GWI', 'Germanwings'],
  ['LAN', 'LATAM Chile'],
  ['TAM', 'TAM Brazilian Airlines'],
  ['SKU', 'Sky Airline'],
  ['SKY', 'Skymark Airlines'],
  ['TOM', 'TUI Airways'],
  ['TUI', 'TUIfly'],
  ['JAF', 'TUI fly Belgium'],
]);

describe('toCallsign', () => {
  it('FLCS-001: "LH 716", "LH0716", "lh716" and "LH-716" all fly as DLH716', () => {
    for (const booked of ['LH 716', 'LH0716', 'lh716', 'LH-716', ' LH 0716 ']) {
      expect(toCallsign(booked, null, TABLE)).toBe('DLH716');
    }
  });

  it('FLCS-002: codes with a digit map like any other, and a letter suffix stays', () => {
    expect(toCallsign('U2 1234', null, TABLE)).toBe('EZY1234');
    expect(toCallsign('4U9520', null, TABLE)).toBe('GWI9520');
    expect(toCallsign('LH 7A', null, TABLE)).toBe('DLH7A');
  });

  it('FLCS-003: a number already in ICAO form is taken as it is, its zeros trimmed', () => {
    expect(toCallsign('DLH716', null, TABLE)).toBe('DLH716');
    expect(toCallsign('BAW0012', null, TABLE)).toBe('BAW12');
    expect(toCallsign('EZY0', null, TABLE)).toBe('EZY0');
  });

  it('FLCS-004: a bare number borrows the airline code, never an airline name', () => {
    expect(toCallsign('716', 'LH', TABLE)).toBe('DLH716');
    expect(toCallsign('0716', 'dlh', TABLE)).toBe('DLH716');
    expect(toCallsign('716', 'Lufthansa', TABLE)).toBeNull();
    expect(toCallsign('716', 'XX', TABLE)).toBeNull();
    expect(toCallsign('716', null, TABLE)).toBeNull();
  });

  it('FLCS-005: an unknown code, an empty or odd number and no number at all answer null', () => {
    expect(toCallsign('XX 716', null, TABLE)).toBeNull();
    expect(toCallsign('', null, TABLE)).toBeNull();
    expect(toCallsign('   ', null, TABLE)).toBeNull();
    expect(toCallsign('LH 12345', null, TABLE)).toBeNull();
    expect(toCallsign('Lufthansa', null, TABLE)).toBeNull();
    expect(toCallsign(null, 'LH', TABLE)).toBeNull();
    expect(toCallsign(undefined, 'LH', TABLE)).toBeNull();
  });

  it('FLCS-007: a shared IATA code flies under the operating airline the airline field names in ICAO form (#3463)', () => {
    expect(toCallsign('LA3001', 'TAM', TABLE, NAMES)).toBe('TAM3001');
    expect(toCallsign('LA 3001', ' TAM ', TABLE, NAMES)).toBe('TAM3001');
    // Typed in small letters the code still counts when it is a word of the operator's own name.
    expect(toCallsign('LA3001', 'tam', TABLE, NAMES)).toBe('TAM3001');
    expect(toCallsign('LA3001', 'Tam', TABLE, NAMES)).toBe('TAM3001');
    expect(toCallsign('LA3001', 'LAN', TABLE, NAMES)).toBe('LAN3001');
    expect(toCallsign('XX 716', 'DLH', TABLE, NAMES)).toBe('DLH716');
    // The bundled table maps LA to LAN only, as in the report.
    expect(toCallsign('LA3001', 'TAM')).toBe('TAM3001');
    expect(toCallsign('LA3001', 'tam')).toBe('TAM3001');
  });

  it('FLCS-008: without an ICAO operator the IATA code keeps its table prefix', () => {
    expect(toCallsign('LA3001', null, TABLE, NAMES)).toBe('LAN3001');
    expect(toCallsign('LA3001', 'LATAM', TABLE, NAMES)).toBe('LAN3001');
    expect(toCallsign('LA3001', 'JJ', TABLE, NAMES)).toBe('LAN3001');
    // A name that only spells like a code, or a code no airline in the table flies under, is not an operator.
    expect(toCallsign('H2 123', 'Sky', TABLE, NAMES)).toBe('SKU123');
    expect(toCallsign('LH 716', 'ABC', TABLE, NAMES)).toBe('DLH716');
    expect(toCallsign('DLH716', 'TAM', TABLE, NAMES)).toBe('DLH716');
    // Without names to tell a brand from a code the table prefix stays.
    expect(toCallsign('LA3001', 'TAM', TABLE, new Map())).toBe('LAN3001');
  });

  it("FLCS-009: a brand name in capitals that spells like a sister airline's ICAO code keeps the table prefix", () => {
    expect(toCallsign('BY 123', 'TUI', TABLE, NAMES)).toBe('TOM123');
    expect(toCallsign('TB 123', 'TUI', TABLE, NAMES)).toBe('JAF123');
    expect(toCallsign('H2 123', 'SKY', TABLE, NAMES)).toBe('SKU123');
    expect(toCallsign('X3 123', 'TUI', TABLE, NAMES)).toBe('TUI123');
    // A mixed case word is a code only when it is a word of that airline's own name.
    expect(toCallsign('LH 716', 'Sky', TABLE, NAMES)).toBe('DLH716');
    // The same against the bundled table and names.
    expect(toCallsign('BY 123', 'TUI')).toBe('TOM123');
    expect(toCallsign('TB 123', 'TUI')).toBe('JAF123');
    expect(toCallsign('H2 123', 'SKY')).toBe('SKU123');
    expect(toCallsign('BR 61', 'EVA')).toBe('EVA61');
  });

  it('FLCS-006: the bundled table maps the big carriers, once read and then kept', () => {
    const table = airlineTable();
    expect(table.get('LH')).toBe('DLH');
    expect(table.get('BA')).toBe('BAW');
    expect(table.get('U2')).toBe('EZY');
    expect(airlineTable()).toBe(table);
    expect(airlineNames().get('TAM')).toBe('TAM Brazilian Airlines');
    expect(airlineNames()).toBe(airlineNames());
    expect(toCallsign('LH 400')).toBe('DLH400');
  });
});
