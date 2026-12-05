import { lookup } from 'mime-types';
import { open, type FileHandle } from 'node:fs/promises';

/**
 * ftyp major brands of a still HEIF/AVIF image. Only these may take the
 * in-memory image path; any other ISO BMFF file is a movie and has to be
 * walked as one, or it is refused.
 */
const STILL_IMAGE_BRANDS = new Set(['avif', 'heic', 'heim', 'heis', 'heix', 'miaf', 'mif1', 'mif2']);

/** Top-level atoms an old QuickTime file may start with instead of ftyp. */
const QUICKTIME_LEAD_ATOMS = new Set(['free', 'mdat', 'moov', 'pnot', 'skip', 'wide']);

type MediaFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'tiff' | 'isobmff' | 'quicktime' | 'ebml' | 'unknown';

export function sniffFormat(head: Buffer): MediaFormat {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length < 8) return 'unknown';
  if (head.readUInt32BE(0) === 0x89504e47) return 'png';
  if (head.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (head.toString('latin1', 4, 8) === 'ftyp') return 'isobmff';
  if (QUICKTIME_LEAD_ATOMS.has(head.toString('latin1', 4, 8))) return 'quicktime';
  if (head.readUInt32BE(0) === 0x1a45dfa3) return 'ebml';
  if (readTiffByteOrder(head, 0, head.length) !== null) return 'tiff';
  if (head.length >= 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return 'unknown';
}

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const ICON_SIGNATURE = Buffer.from([0, 0, 1, 0]);

/** Match raster headers without decoding untrusted pixel data on upload. */
export async function fileMatchesRasterType(file: string, contentType: string): Promise<boolean> {
  const handle = await open(file, 'r');
  try {
    const head = await readAt(handle, 0, 16);
    const format = sniffFormat(head);
    switch (contentType) {
      case 'image/apng':
      case 'image/png':
        return head.subarray(0, 8).equals(PNG_SIGNATURE);
      case 'image/gif':
        return ['GIF87a', 'GIF89a'].includes(head.toString('latin1', 0, 6));
      case 'image/avif':
      case 'image/heic':
      case 'image/heif':
        return format === 'isobmff' && isStillImageBrand(head);
      case 'image/bmp':
        return head.length >= 14 && head.toString('latin1', 0, 2) === 'BM';
      case 'image/vnd.microsoft.icon':
      case 'image/x-icon':
        return head.length >= 6 && head.subarray(0, 4).equals(ICON_SIGNATURE);
      default:
        return contentType === `image/${format}`;
    }
  } finally {
    await handle.close();
  }
}

/** 'le' or 'be' for a TIFF header at `base`, null when there is none. */
export function readTiffByteOrder(buf: Buffer, base: number, limit: number): 'le' | 'be' | null {
  if (base + 8 > limit) return null;
  if (buf[base] === 0x49 && buf[base + 1] === 0x49 && buf.readUInt16LE(base + 2) === 42) return 'le';
  if (buf[base] === 0x4d && buf[base + 1] === 0x4d && buf.readUInt16BE(base + 2) === 42) return 'be';
  return null;
}

/** Whether the ftyp box at the start of `head` names a still HEIF/AVIF image. */
export function isStillImageBrand(head: Buffer): boolean {
  return head.length >= 12 && STILL_IMAGE_BRANDS.has(head.toString('latin1', 8, 12));
}

export async function readAt(handle: FileHandle, position: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buf, 0, length, position);
  return buf.subarray(0, bytesRead);
}

const RASTER_IMAGE_TYPES = new Set([
  'image/apng',
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/vnd.microsoft.icon',
  'image/webp',
  'image/x-icon',
]);

export function rasterImageType(key: string): string | undefined {
  const type = lookup(key);
  return type && RASTER_IMAGE_TYPES.has(type) ? type : undefined;
}
