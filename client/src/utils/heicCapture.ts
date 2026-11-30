/**
 * When and where an iPhone photo was taken, read from the HEIC itself.
 *
 * The browser has to turn a HEIC into a JPEG before it can go up (convertHeic.ts),
 * and the JPEG that comes out carries no EXIF, so the capture time and the place
 * were lost on the way (#3120). This reads them from the HEIC first, so the upload
 * can hand them to the server beside the converted file.
 *
 * A tiny reader rather than a library: it needs three tags, and the EXIF parsers
 * that read HEIC weigh tens of kilobytes. It only ever reads what it is asked for:
 * the boxes at the head of the file that say where the EXIF item lies, then that
 * item. Anything it does not understand reads as "nothing found", never an error,
 * so a photo always uploads.
 *
 * The orientation is not carried over: the conversion applies the HEIC's own
 * rotation, so the JPEG already stands upright.
 */

export interface PhotoCapture {
  /** The capture instant as an ISO string. */
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
}

/** The boxes that say where the EXIF lies sit at the front; this is far more than they take. */
const HEAD_BYTES = 1024 * 1024;
/** An EXIF block is a few kilobytes; one larger than this is not what it claims. */
const EXIF_MAX_BYTES = 256 * 1024;

const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const TAG_GPS_LAT_REF = 0x0001;
const TAG_GPS_LAT = 0x0002;
const TAG_GPS_LNG_REF = 0x0003;
const TAG_GPS_LNG = 0x0004;

interface Box {
  type: string;
  /** Where the box's content starts, past its header. */
  body: number;
  end: number;
}

function fourcc(view: DataView, at: number): string {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

/** The boxes laid one after the other between two offsets; a box cut off by the end closes the list. */
function boxesIn(view: DataView, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > to) break;
      size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12);
      header = 16;
    } else if (size === 0) {
      size = to - at;
    }
    if (size < header) break;
    boxes.push({ type: fourcc(view, at + 4), body: at + header, end: Math.min(at + size, to) });
    at += size;
  }
  return boxes;
}

/** An unsigned number of 0, 2, 4 or 8 bytes, as the iloc box sizes them. */
function uint(view: DataView, at: number, bytes: number): number | null {
  if (bytes === 0) return 0;
  if (bytes === 2) return view.getUint16(at);
  if (bytes === 4) return view.getUint32(at);
  if (bytes === 8) return view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);
  return null;
}

/** The item id of the EXIF block, from the item info box. */
function exifItemId(view: DataView, iinf: Box): number | null {
  const version = view.getUint8(iinf.body);
  const first = iinf.body + 4 + (version === 0 ? 2 : 4);
  for (const infe of boxesIn(view, first, iinf.end)) {
    if (infe.type !== 'infe') continue;
    const infeVersion = view.getUint8(infe.body);
    if (infeVersion < 2) continue;
    const wide = infeVersion >= 3;
    const id = wide ? view.getUint32(infe.body + 4) : view.getUint16(infe.body + 4);
    const typeAt = infe.body + 4 + (wide ? 4 : 2) + 2;
    if (fourcc(view, typeAt) === 'Exif') return id;
  }
  return null;
}

/** How the item location box sizes its fields, which depends on its version. */
interface IlocLayout {
  offsetSize: number;
  lengthSize: number;
  baseOffsetSize: number;
  indexSize: number;
  /** Version 2 writes item ids in four bytes, the older ones in two. */
  wideIds: boolean;
  /** Versions 1 and 2 say how each item is stored. */
  hasMethod: boolean;
}

interface IlocItem {
  id: number;
  /** The item's bytes when they lie in the file in one piece (method 0, one extent), else null. */
  extent: { offset: number; length: number } | null;
  /** Where the next item starts. */
  next: number;
}

function readIlocItem(view: DataView, start: number, layout: IlocLayout): IlocItem {
  let at = start;
  const id = layout.wideIds ? view.getUint32(at) : view.getUint16(at);
  at += layout.wideIds ? 4 : 2;
  const method = layout.hasMethod ? view.getUint16(at) & 15 : 0;
  at += (layout.hasMethod ? 2 : 0) + 2; // construction_method, data_reference_index
  const base = uint(view, at, layout.baseOffsetSize);
  at += layout.baseOffsetSize;
  const extents = view.getUint16(at);
  at += 2;
  let extent: IlocItem['extent'] = null;
  for (let i = 0; i < extents; i++) {
    at += layout.indexSize;
    const offset = uint(view, at, layout.offsetSize);
    const length = uint(view, at + layout.offsetSize, layout.lengthSize);
    at += layout.offsetSize + layout.lengthSize;
    const whole = method === 0 && extents === 1 && base !== null && offset !== null && length !== null;
    if (whole) extent = { offset: base + offset, length };
  }
  return { id, extent, next: at };
}

/** Where in the file an item's bytes lie, from the item location box; null unless they lie there in one piece. */
function itemExtent(view: DataView, iloc: Box, itemId: number): { offset: number; length: number } | null {
  const version = view.getUint8(iloc.body);
  const sizes = view.getUint8(iloc.body + 4);
  const more = view.getUint8(iloc.body + 5);
  const hasMethod = version === 1 || version === 2;
  const layout: IlocLayout = {
    offsetSize: sizes >> 4,
    lengthSize: sizes & 15,
    baseOffsetSize: more >> 4,
    indexSize: hasMethod ? more & 15 : 0,
    wideIds: version >= 2,
    hasMethod,
  };
  const countAt = iloc.body + 6;
  const count = layout.wideIds ? view.getUint32(countAt) : view.getUint16(countAt);
  let at = countAt + (layout.wideIds ? 4 : 2);
  for (let i = 0; i < count; i++) {
    const item = readIlocItem(view, at, layout);
    if (item.id === itemId) return item.extent;
    at = item.next;
  }
  return null;
}

/** Reads the TIFF structure of an EXIF block: its byte order, its offsets and its values. */
class Tiff {
  private readonly little: boolean;

  constructor(
    private readonly view: DataView,
    private readonly start: number
  ) {
    this.little = view.getUint16(start) === 0x4949;
  }

  u16(at: number): number {
    return this.view.getUint16(this.start + at, this.little);
  }

  u32(at: number): number {
    return this.view.getUint32(this.start + at, this.little);
  }

  /** The tags of one directory, by tag number, each as the offset of its 12-byte entry. */
  entries(ifd: number): Map<number, number> {
    const tags = new Map<number, number>();
    const count = this.u16(ifd);
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      tags.set(this.u16(entry), entry);
    }
    return tags;
  }

  ascii(entry: number | undefined): string | null {
    if (entry === undefined || this.u16(entry + 2) !== 2) return null;
    const count = this.u32(entry + 4);
    if (count > 64) return null;
    const at = count <= 4 ? entry + 8 : this.u32(entry + 8);
    let text = '';
    for (let i = 0; i < count; i++) {
      const code = this.view.getUint8(this.start + at + i);
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    return text;
  }

  /** Degrees, minutes and seconds as three RATIONALs, in decimal degrees. */
  degrees(entry: number | undefined): number | null {
    if (entry === undefined || this.u16(entry + 2) !== 5 || this.u32(entry + 4) !== 3) return null;
    const at = this.u32(entry + 8);
    const parts = [0, 1, 2].map((i) => {
      const denominator = this.u32(at + i * 8 + 4);
      return denominator === 0 ? Number.NaN : this.u32(at + i * 8) / denominator;
    });
    const value = parts[0] + parts[1] / 60 + parts[2] / 3600;
    return Number.isFinite(value) ? value : null;
  }

  pointer(tags: Map<number, number>, tag: number): number | null {
    const entry = tags.get(tag);
    return entry === undefined ? null : this.u32(entry + 8);
  }
}

const EXIF_STAMP = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const EXIF_ZONE = /^([+-])(\d{2}):(\d{2})$/;

/**
 * The instant an EXIF wall-clock stamp names, with the zone the camera wrote
 * beside it, or in this device's zone without one (the phone the photo comes
 * from is the best guess there is). Null for a stamp that is not a real moment.
 */
export function captureInstant(stamp: string | null, zone: string | null): string | null {
  const m = stamp ? EXIF_STAMP.exec(stamp.trim()) : null;
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const real =
    wall.getUTCFullYear() === year &&
    wall.getUTCMonth() === month - 1 &&
    wall.getUTCDate() === day &&
    wall.getUTCHours() === hour &&
    wall.getUTCMinutes() === minute &&
    wall.getUTCSeconds() === second;
  if (!real || year < 1900) return null;
  const z = zone ? EXIF_ZONE.exec(zone.trim()) : null;
  if (z && Number(z[2]) <= 14 && Number(z[3]) <= 59) {
    const minutes = (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3]));
    return new Date(wall.getTime() - minutes * 60000).toISOString();
  }
  return new Date(year, month - 1, day, hour, minute, second).toISOString();
}

/** The capture time and place in an EXIF block that starts with its TIFF header at `start`. */
function readTiff(view: DataView, start: number): PhotoCapture {
  const tiff = new Tiff(view, start);
  const ifd0 = tiff.entries(tiff.u32(4));
  const exifIfd = tiff.pointer(ifd0, TAG_EXIF_IFD);
  const exif = exifIfd === null ? new Map<number, number>() : tiff.entries(exifIfd);
  const takenAt = captureInstant(
    tiff.ascii(exif.get(TAG_DATE_TIME_ORIGINAL)),
    tiff.ascii(exif.get(TAG_OFFSET_TIME_ORIGINAL))
  );
  const gpsIfd = tiff.pointer(ifd0, TAG_GPS_IFD);
  const gps = gpsIfd === null ? new Map<number, number>() : tiff.entries(gpsIfd);
  const latitude = tiff.degrees(gps.get(TAG_GPS_LAT));
  const longitude = tiff.degrees(gps.get(TAG_GPS_LNG));
  const lat = latitude === null ? null : tiff.ascii(gps.get(TAG_GPS_LAT_REF)) === 'S' ? -latitude : latitude;
  const lng = longitude === null ? null : tiff.ascii(gps.get(TAG_GPS_LNG_REF)) === 'W' ? -longitude : longitude;
  // A pair or nothing, inside the globe, and not the 0,0 a receiver without a fix writes.
  const place = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
  return { takenAt, lat: place ? lat : null, lng: place ? lng : null };
}

/** Where the TIFF header starts in an EXIF item: after the offset its first four bytes name. */
function tiffStart(view: DataView): number | null {
  const named = 4 + view.getUint32(0);
  const isHeader = (at: number) =>
    at + 8 <= view.byteLength && (view.getUint32(at) === 0x49492a00 || view.getUint32(at) === 0x4d4d002a);
  if (isHeader(named)) return named;
  // Some writers leave the offset at 0 and put "Exif\0\0" before the header anyway.
  return isHeader(10) ? 10 : null;
}

/**
 * When and where a HEIC photo was taken, or null when the file holds neither,
 * or is not a HEIC this reader understands.
 */
export async function readHeicCapture(file: Blob): Promise<PhotoCapture | null> {
  try {
    const head = new DataView(await file.slice(0, HEAD_BYTES).arrayBuffer());
    const meta = boxesIn(head, 0, head.byteLength).find((box) => box.type === 'meta');
    if (!meta) return null;
    const children = boxesIn(head, meta.body + 4, meta.end);
    const iinf = children.find((box) => box.type === 'iinf');
    const iloc = children.find((box) => box.type === 'iloc');
    if (!iinf || !iloc) return null;
    const id = exifItemId(head, iinf);
    const extent = id === null ? null : itemExtent(head, iloc, id);
    if (!extent || extent.length < 12 || extent.length > EXIF_MAX_BYTES || extent.offset + extent.length > file.size) {
      return null;
    }
    const exif = new DataView(await file.slice(extent.offset, extent.offset + extent.length).arrayBuffer());
    const start = tiffStart(exif);
    if (start === null) return null;
    const capture = readTiff(exif, start);
    return capture.takenAt || capture.lat !== null ? capture : null;
  } catch {
    // A truncated or foreign file reads past its end: nothing to carry over.
    return null;
  }
}
