// FE-HEICCAP-001 to FE-HEICCAP-007
import { describe, expect, it } from 'vitest';
import { captureInstant, readHeicCapture } from './heicCapture';

type Dms = [number, number, number];

interface TiffFields {
  stamp?: string;
  zone?: string;
  lat?: Dms;
  latRef?: string;
  lng?: Dms;
  lngRef?: string;
}

/** An EXIF TIFF block with an EXIF and a GPS directory, in either byte order. */
function buildTiff(little: boolean, fields: TiffFields): Uint8Array {
  const buffer = new ArrayBuffer(512);
  const view = new DataView(buffer);
  const u16 = (at: number, value: number) => view.setUint16(at, value, little);
  const u32 = (at: number, value: number) => view.setUint32(at, value, little);
  let data = 300;
  const text = (value: string) => {
    const at = data;
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    view.setUint8(at + value.length, 0);
    data += value.length + 1;
    return at;
  };
  const rational = (dms: Dms) => {
    const at = data;
    dms.forEach((part, i) => {
      u32(at + i * 8, Math.round(part * 1000));
      u32(at + i * 8 + 4, 1000);
    });
    data += 24;
    return at;
  };
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    u16(at, tag);
    u16(at + 2, type);
    u32(at + 4, count);
    u32(at + 8, value);
  };
  view.setUint16(0, little ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  // IFD0: the pointers to the EXIF (at 40) and GPS (at 120) directories.
  u16(8, 2);
  entry(10, 0x8769, 4, 1, 40);
  entry(22, 0x8825, 4, 1, 120);
  const exif: Array<[number, string]> = [];
  if (fields.stamp) exif.push([0x9003, fields.stamp]);
  if (fields.zone) exif.push([0x9011, fields.zone]);
  u16(40, exif.length);
  exif.forEach(([tag, value], i) => entry(42 + i * 12, tag, 2, value.length + 1, text(value)));
  const inlineRef = (at: number, tag: number, ref: string) => {
    entry(at, tag, 2, 2, 0);
    view.setUint8(at + 8, ref.charCodeAt(0));
  };
  u16(120, fields.lat && fields.lng ? 4 : 0);
  if (fields.lat && fields.lng) {
    inlineRef(122, 0x0001, fields.latRef ?? 'N');
    entry(134, 0x0002, 5, 3, rational(fields.lat));
    inlineRef(146, 0x0003, fields.lngRef ?? 'E');
    entry(158, 0x0004, 5, 3, rational(fields.lng));
  }
  return new Uint8Array(buffer);
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function bytes(...values: Array<[number, number]>): Uint8Array {
  const out = new Uint8Array(values.reduce((sum, [, size]) => sum + size, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [value, size] of values) {
    if (size === 1) view.setUint8(at, value);
    else if (size === 2) view.setUint16(at, value);
    else view.setUint32(at, value);
    at += size;
  }
  return out;
}

const ascii = (value: string) => new Uint8Array([...value].map((c) => c.charCodeAt(0)));

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const body = concat(...parts);
  return concat(bytes([body.length + 8, 4]), ascii(type), body);
}

/** A HEIC whose meta box names one Exif item and places it in the mdat. */
function buildHeic(tiff: Uint8Array, itemType = 'Exif'): Blob {
  const item = concat(bytes([6, 4]), ascii('Exif\0\0'), tiff);
  const ftyp = box('ftyp', ascii('heic'), bytes([0, 4]), ascii('mif1heic'));
  // infe version 2: item 1, no protection, of the given type, with an empty name.
  const infe = box('infe', bytes([2 << 24, 4], [1, 2], [0, 2]), ascii(itemType), ascii('\0'));
  // iloc version 0: four-byte offsets and lengths, no base offset, one item in one extent.
  const iloc = (offset: number) =>
    box('iloc', bytes([0, 4], [0x44, 1], [0, 1], [1, 2], [1, 2], [0, 2], [1, 2], [offset, 4], [item.length, 4]));
  const hdlr = box('hdlr', bytes([0, 4], [0, 4]), ascii('pict'), new Uint8Array(13));
  const iinf = box('iinf', bytes([0, 4], [1, 2]), infe);
  const meta = (offset: number) => box('meta', bytes([0, 4]), hdlr, iinf, iloc(offset));
  const at = ftyp.length + meta(0).length + 8;
  return new Blob([concat(ftyp, meta(at), box('mdat', item))]);
}

describe('readHeicCapture', () => {
  it('FE-HEICCAP-001: reads the capture time with its zone and the place, south and west signed', async () => {
    const tiff = buildTiff(false, {
      stamp: '2026:05:30 15:52:19',
      zone: '+02:00',
      lat: [64, 8, 47.76],
      latRef: 'S',
      lng: [21, 56, 33.36],
      lngRef: 'W',
    });

    const capture = await readHeicCapture(buildHeic(tiff));

    expect(capture?.takenAt).toBe('2026-05-30T13:52:19.000Z');
    expect(capture?.lat).toBeCloseTo(-64.1466, 4);
    expect(capture?.lng).toBeCloseTo(-21.9426, 4);
  });

  it('FE-HEICCAP-002: reads a little-endian block, and a stamp without a zone as this device local time', async () => {
    const tiff = buildTiff(true, { stamp: '2026:01:02 03:04:05', lat: [48, 51, 30], lng: [2, 17, 40] });

    const capture = await readHeicCapture(buildHeic(tiff));

    expect(capture?.takenAt).toBe(new Date(2026, 0, 2, 3, 4, 5).toISOString());
    expect(capture?.lat).toBeCloseTo(48.858333, 5);
    expect(capture?.lng).toBeCloseTo(2.294444, 5);
  });

  it('FE-HEICCAP-003: the 0,0 of a receiver without a fix is no place, the time still counts', async () => {
    const tiff = buildTiff(false, { stamp: '2026:05:30 15:52:19', zone: '+00:00', lat: [0, 0, 0], lng: [0, 0, 0] });

    expect(await readHeicCapture(buildHeic(tiff))).toEqual({
      takenAt: '2026-05-30T15:52:19.000Z',
      lat: null,
      lng: null,
    });
  });

  it('FE-HEICCAP-004: a HEIC with neither time nor place, or without an Exif item, reads as nothing', async () => {
    expect(await readHeicCapture(buildHeic(buildTiff(false, {})))).toBeNull();
    const tiff = buildTiff(false, { stamp: '2026:05:30 15:52:19' });
    expect(await readHeicCapture(buildHeic(tiff, 'mime'))).toBeNull();
  });

  it('FE-HEICCAP-005: a file that is no HEIC, or is cut short, reads as nothing rather than failing', async () => {
    expect(await readHeicCapture(new Blob(['not a heic at all']))).toBeNull();
    const whole = buildHeic(buildTiff(false, { stamp: '2026:05:30 15:52:19' }));
    const cut = whole.slice(0, whole.size - 200);
    expect(await readHeicCapture(cut)).toBeNull();
  });
});

describe('captureInstant', () => {
  it('FE-HEICCAP-006: applies a negative zone, and refuses a zone that is out of range', () => {
    expect(captureInstant('2026:05:30 15:52:19', '-05:30')).toBe('2026-05-30T21:22:19.000Z');
    expect(captureInstant('2026:05:30 15:52:19', '+15:00')).toBe(new Date(2026, 4, 30, 15, 52, 19).toISOString());
  });

  it('FE-HEICCAP-007: a stamp that is not a real moment is null', () => {
    expect(captureInstant('2026:02:30 10:00:00', null)).toBeNull();
    expect(captureInstant('0000:00:00 00:00:00', null)).toBeNull();
    expect(captureInstant('yesterday', null)).toBeNull();
    expect(captureInstant(null, '+02:00')).toBeNull();
  });
});
