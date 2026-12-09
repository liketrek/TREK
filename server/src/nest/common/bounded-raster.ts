import { readImageHeader } from './image-header';

import { open } from 'node:fs/promises';

/** How large an image may be before TREK decodes it: its stored file, its decoded pixels and its longest edge. */
export interface RasterBudget {
  maxFileBytes: number;
  maxPixels: number;
  maxEdge: number;
}

/** Images decoded for anyone holding a link (public renditions) and checked on upload (avatars). */
export const PUBLIC_RASTER_BUDGET: RasterBudget = {
  maxFileBytes: 32 * 1024 * 1024,
  maxPixels: 40_000_000,
  maxEdge: 16_384,
};

/**
 * Thumbnails of journey photos, which their owners' own gallery shows as well
 * as a public share. Jimp's own JPEG limit of 100 MP, so 45 to 61 MP camera
 * files, 50 MP phone photos and their panoramas keep getting a thumbnail. The
 * edge is the largest a JPEG can declare.
 */
export const THUMBNAIL_RASTER_BUDGET: RasterBudget = {
  maxFileBytes: 128 * 1024 * 1024,
  maxPixels: 100_000_000,
  maxEdge: 65_535,
};

/** Enough for the frame header of a JPEG behind its EXIF and ICC segments. */
const HEADER_PROBE_BYTES = 256 * 1024;
const MAX_TIFF_PAGES = 64;
const TIFF_SIZE_TAGS = new Set([256, 257, 258, 262, 277, 322, 323]);
const TIFF_UNSUPPORTED_TAGS = new Set([330, 50885]);

type RasterInfo = { width: number; height: number; mimeType: string };
type ReadInteger = (offset: number) => number;
type TiffReaders = { short: ReadInteger; long: ReadInteger };

function fitsRaster(width: number, height: number, budget: RasterBudget): boolean {
  const { maxEdge, maxPixels } = budget;
  return width > 0 && height > 0 && width <= maxEdge && height <= maxEdge && width * height <= maxPixels;
}

function tiffValue(data: Buffer, short: ReadInteger, long: ReadInteger, entry: number, tag: number): number | null {
  const type = short(entry + 2);
  const count = long(entry + 4);
  if ((type !== 3 && type !== 4) || count < 1 || count > (tag === 258 ? 4 : 1)) return null;
  const size = type === 3 ? 2 : 4;
  const offset = count * size <= 4 ? entry + 8 : long(entry + 8);
  if (offset + count * size > data.length) return null;
  return type === 3 ? short(offset) : long(offset);
}

function readTiffPage(data: Buffer, read: TiffReaders, directory: number, budget: RasterBudget) {
  const { short, long } = read;
  if (directory < 8 || directory + 2 > data.length) return null;
  const end = directory + 2 + short(directory) * 12;
  if (end + 4 > data.length) return null;
  const tags = new Map<number, number>();
  for (let entry = directory + 2; entry < end; entry += 12) {
    const tag = short(entry);
    if (TIFF_UNSUPPORTED_TAGS.has(tag)) return null;
    if (!TIFF_SIZE_TAGS.has(tag)) continue;
    const value = tiffValue(data, short, long, entry, tag);
    if (value === null) return null;
    tags.set(tag, value);
  }
  const width = tags.get(256) ?? 0;
  const height = tags.get(257) ?? 0;
  if (!fitsRaster(width, height, budget) || tags.get(262) === 32803) return null;
  const samples = tags.get(277) ?? 1;
  const bits = tags.get(258) ?? 1;
  if (samples < 1 || samples > 4 || bits < 1 || bits > 32) return null;
  const tileWidth = tags.get(322) ?? 0;
  const tileHeight = tags.get(323) ?? 0;
  if ((tileWidth || tileHeight) && !fitsRaster(tileWidth, tileHeight, budget)) return null;
  const bytes = (width * height + tileWidth * tileHeight) * Math.max(4, Math.ceil((samples * bits) / 8));
  return { width, height, bytes, next: long(end) };
}

function readTiffHeader(data: Buffer, budget: RasterBudget): RasterInfo | null {
  const littleEndian = data.toString('latin1', 0, 2) === 'II';
  const short = littleEndian ? data.readUInt16LE.bind(data) : data.readUInt16BE.bind(data);
  const long = littleEndian ? data.readUInt32LE.bind(data) : data.readUInt32BE.bind(data);
  if ((!littleEndian && data.toString('latin1', 0, 2) !== 'MM') || short(2) !== 42) return null;

  let directory = long(4);
  let first: RasterInfo | null = null;
  let decodedBytes = 0;
  for (let page = 0; directory; page++) {
    if (page === MAX_TIFF_PAGES) return null;
    const info = readTiffPage(data, { short, long }, directory, budget);
    if (!info) return null;
    decodedBytes += info.bytes;
    if (decodedBytes > budget.maxPixels * 4) return null;
    first ??= { width: info.width, height: info.height, mimeType: 'image/tiff' };
    directory = info.next;
  }
  return first;
}

function skipGifBlocks(data: Buffer, offset: number): number {
  while (offset < data.length) {
    const blockSize = data[offset++];
    if (blockSize === 0) return offset;
    offset += blockSize;
  }
  return data.length;
}

function gifPaletteBytes(flags: number): number {
  return flags & 0x80 ? 3 * (2 << (flags & 7)) : 0;
}

function readGifHeader(data: Buffer, budget: RasterBudget): RasterInfo | null {
  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
  if (!fitsRaster(width, height, budget)) return null;
  let offset = 13 + gifPaletteBytes(data[10]);
  let frames = 0;
  while (offset < data.length) {
    const block = data[offset++];
    if (block === 0x3b) return frames ? { width, height, mimeType: 'image/gif' } : null;
    if (block === 0x21) {
      offset = skipGifBlocks(data, offset + 1);
      continue;
    }
    if (block !== 0x2c || offset + 9 > data.length || ++frames > 1_000) return null;
    if (!fitsRaster(data.readUInt16LE(offset + 4), data.readUInt16LE(offset + 6), budget)) return null;
    offset = skipGifBlocks(data, offset + 10 + gifPaletteBytes(data[offset + 8]));
  }
  return null;
}

function readRasterHeader(data: Buffer, budget: RasterBudget): RasterInfo | null {
  const common = readImageHeader(data);
  if (common) return common;

  const signature = data.toString('latin1', 0, 6);
  if (data.length >= 13 && (signature === 'GIF87a' || signature === 'GIF89a')) {
    return readGifHeader(data, budget);
  }
  if (data.length >= 26 && signature.startsWith('BM')) {
    const dibSize = data.readUInt32LE(14);
    if (dibSize < 40 || 14 + dibSize > data.length) return null;
    return { width: data.readInt32LE(18), height: Math.abs(data.readInt32LE(22)), mimeType: 'image/bmp' };
  }
  return data.length >= 8 ? readTiffHeader(data, budget) : null;
}

export function boundedRasterHeader(data: Buffer, budget: RasterBudget = PUBLIC_RASTER_BUDGET): RasterInfo | null {
  const header = readRasterHeader(data, budget);
  return header && fitsRaster(header.width, header.height, budget) ? header : null;
}

/** Limit the compressed input independently of the decoded pixel budget. */
export async function readRasterFile(path: string, maxBytes: number): Promise<Buffer | null> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size === 0 || size > maxBytes) return null;
    const data = Buffer.alloc(size);
    const { bytesRead } = await file.read(data);
    return bytesRead === size ? data : null;
  } finally {
    await file.close();
  }
}

/**
 * Read a stored image only when its file size and its declared raster both
 * fit the budget, so a small file that decodes to a huge bitmap never reaches
 * the decoder. A raster its first bytes already declare too large is refused
 * before the rest of the file is read. Hand the bytes to Jimp with
 * `boundedJpegOptions(budget)` as well.
 */
export async function readBoundedRasterFile(
  path: string,
  budget: RasterBudget,
): Promise<{ bytes: Buffer; width: number; height: number } | null> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size === 0 || size > budget.maxFileBytes) return null;
    const probe = Buffer.alloc(Math.min(size, HEADER_PROBE_BYTES));
    if ((await file.read(probe, 0, probe.length, 0)).bytesRead !== probe.length) return null;
    const early = readRasterHeader(probe, budget);
    if (early && !fitsRaster(early.width, early.height, budget)) return null;

    let bytes = probe;
    if (size > probe.length) {
      bytes = Buffer.alloc(size);
      probe.copy(bytes);
      const rest = size - probe.length;
      if ((await file.read(bytes, probe.length, rest, probe.length)).bytesRead !== rest) return null;
    }
    const header = boundedRasterHeader(bytes, budget);
    return header ? { bytes, width: header.width, height: header.height } : null;
  } finally {
    await file.close();
  }
}

/** Jimp's own JPEG cap, matched to the pixel budget the header check applies. */
export function boundedJpegOptions(budget: RasterBudget) {
  return { 'image/jpeg': { maxResolutionInMP: budget.maxPixels / 1_000_000 } };
}
