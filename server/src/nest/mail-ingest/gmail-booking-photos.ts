import { safeFetch } from '../../utils/ssrfGuard';
import { boundedRasterHeader } from '../common/bounded-raster';
import { bookingListingPhoto, type BookingImportPreviewItem } from '@trek/shared';
import { Parser } from 'htmlparser2';
import sharp from 'sharp';

const photoBudget = { maxFileBytes: 6 * 1024 * 1024, maxPixels: 16_000_000, maxEdge: 8192 };

export async function downloadListingPhoto(source: string) {
  const url = bookingListingPhoto(source);
  if (!url) throw new Error('Unsupported listing photo');
  const response = await safeFetch(url, {
    headers: { Accept: 'image/jpeg, image/webp, image/png' }, redirect: 'error', signal: AbortSignal.timeout(8000),
  }, { maxBytes: photoBudget.maxFileBytes });
  if (!response.ok) throw new Error('Listing photo unavailable');
  const bytes = Buffer.from(await response.arrayBuffer());
  const info = boundedRasterHeader(bytes, photoBudget);
  if (!info || !['image/jpeg', 'image/webp', 'image/png'].includes(info.mimeType) || info.width < 120 || info.height < 80)
    throw new Error('Invalid listing photo');
  return sharp(bytes, { limitInputPixels: photoBudget.maxPixels, failOn: 'error' })
    .rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
}

type Photo = { url: string; name: string; structured: boolean };

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function candidates(html: string) {
  const photos: Photo[] = [];
  function add(value: unknown, label: unknown, structured = false) {
    if (photos.length >= 32) return;
    const url = bookingListingPhoto(value);
    if (!url) return;
    const name = typeof label === 'string' ? normalize(label.slice(0, 256)) : '';
    if (!/\b(?:logo|avatar|host|profile|sponsored|recommended|advertisement)\b/.test(name)) {
      photos.push({ url, name, structured });
    }
  }

  function reservationData(text: string) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return; }
    const records = Array.isArray(data) ? data : [data];
    for (const record of records.slice(0, 32)) {
      const place = record?.reservationFor;
      if (!place) continue;
      const image = Array.isArray(place.image) ? place.image[0] : place.image;
      add(image?.url ?? image?.contentUrl ?? image, place.name, true);
    }
  }

  let json: string | undefined;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === 'script' && attrs.type?.toLowerCase() === 'application/ld+json') json = '';
      if (tag === 'meta' && attrs.itemprop === 'image') add(attrs.content, '', true);
      if (tag !== 'img' || 'hidden' in attrs || attrs['aria-hidden'] === 'true') return;
      if ([attrs.width, attrs.height].some((size) => size && !size.endsWith('%') && parseInt(size, 10) < 80)) return;
      add(attrs.src, attrs.alt || attrs.title);
    },
    ontext(text) { if (json !== undefined) json += text; },
    onclosetag(tag) {
      if (tag === 'script' && json !== undefined) {
        reservationData(json);
        json = undefined;
      }
    },
  });
  parser.end(html);
  return photos;
}

function compatible(item: BookingImportPreviewItem, photo: Photo) {
  const host = new URL(photo.url).hostname;
  if (host.endsWith('.otstatic.com')) return item.type === 'restaurant';
  if (host.endsWith('.muscache.com')) return item.type === 'hotel' || !!item._accommodation ||
    (!!photo.name && ['activity', 'tour', 'event'].includes(item.type));
  if (/\.(?:bstatic\.com|agoda\.net|trvl-media\.com)$/.test(host)) return item.type === 'hotel' || !!item._accommodation;
  return ['activity', 'tour', 'event'].includes(item.type);
}

export function withBookingPhotos(items: BookingImportPreviewItem[], html: string) {
  const bookings = items.filter((item) => item._accommodation || ['hotel', 'activity', 'tour', 'event', 'restaurant'].includes(item.type));
  if (!html || !bookings.length) return items;
  const photos = candidates(html);
  if (!photos.length) return items;
  const listings = bookings.map((item) => ({
    item,
    names: [item.title, item._venue?.name ?? ''].map(normalize).filter(Boolean),
    photos: [] as Photo[],
  }));
  for (const photo of photos) {
    const eligible = listings.filter(({ item }) => compatible(item, photo));
    if (!photo.name) {
      if (listings.length === 1 && eligible.length === 1) eligible[0].photos.push(photo);
      continue;
    }
    const exact = eligible.filter(({ names }) => names.includes(photo.name));
    const matches = exact.length ? exact : eligible.filter(({ names }) =>
      names.some((name) => name.length >= 4 && ` ${photo.name} `.includes(` ${name} `)));
    if (matches.length === 1) matches[0].photos.push(photo);
  }
  return items.map((item) => {
    const eligible = listings.find((listing) => listing.item === item)?.photos;
    if (!eligible?.length) return item;
    const named = eligible.filter((photo) => photo.name);
    const choices = named.length ? named : eligible;
    const structured = choices.filter((photo) => photo.structured);
    const urls = new Set((structured.length ? structured : choices).map((photo) => photo.url));
    return urls.size === 1 ? { ...item, _listing_photo: [...urls][0] } : item;
  });
}