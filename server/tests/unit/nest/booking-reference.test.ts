import { looksLikeBookingReference } from '../../../src/nest/accommodations/booking-reference';

import { describe, expect, it } from 'vitest';

describe('looksLikeBookingReference', () => {
  it.each([
    undefined,
    null,
    '',
    '   ',
    'TBA',
    'tbd',
    'T.B.C.',
    'N/A',
    'n.a.',
    'none',
    'NONE',
    'null',
    'pending',
    'PENDING',
    'unknown',
    'UNCONFIRMED',
    'todo',
    'TODO',
    'x',
    'XX',
    'xxx',
    '?',
    '???',
    '---',
    '0',
    '0000',
    'Hilton',
    'Booked',
    'not_booked_yet',
    'NOT-BOOKED-YET',
    'NOT BOOKED YET: pick a hotel',
    'Waiting for the hotel',
    'OFFEN',
    'AUSSTEHEND',
    'NON-RÉSERVÉ',
    'PENDIENTE',
    'ONBEKEND',
    '未定',
  ])('BOOKREF-001: %j is not a booking reference', (value) => {
    expect(looksLikeBookingReference(value)).toBe(false);
  });

  it.each([
    'ABC-12345',
    '  ABC-12345  ',
    '1234 567 890',
    '4012345678',
    '#4012345678',
    'ab12cd',
    'STAY-1',
    'XYZ',
    'XKQZPR',
    'HMKZTRQXWP',
    'BOOKING-1',
    'H.123/45',
  ])('BOOKREF-002: %j is a booking reference', (value) => {
    expect(looksLikeBookingReference(value)).toBe(true);
  });
});
