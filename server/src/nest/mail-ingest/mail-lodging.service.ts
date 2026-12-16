import { readCappedJson } from '../../utils/cappedFetch';
import { safeFetch } from '../../utils/ssrfGuard';
import { RuntimeEnvService } from '../app-config/runtime-env.service';
import type { PlaceCreateInput } from '../places/places.service';
import { Injectable, Logger } from '@nestjs/common';
import type { BookingImportPreviewItem } from '@trek/shared';

import { z } from 'zod';

const propertySchema = z.object({
  name: z.string().optional(),
  listing_id: z.string().optional(),
  property_token: z.string().optional(),
  gps_coordinates: z
    .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
    .optional(),
  thumbnail: z.string().optional(),
  images: z
    .array(z.union([z.string(), z.object({ thumbnail: z.string().optional(), original_image: z.string().optional() })]))
    .optional(),
});
const responseSchema = z.object({
  error: z.string().optional(),
  properties: z.array(propertySchema).optional(),
  organic_results: z.array(propertySchema).optional(),
  sections: z
    .array(
      z.object({
        photos: z
          .array(z.object({ photo_url: z.string().optional(), thumbnail_url: z.string().optional() }))
          .optional(),
      }),
    )
    .optional(),
});

function imageUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function normalized(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function roomId(website: string | undefined): string | undefined {
  if (!website) return undefined;
  try {
    const url = new URL(website);
    if (!/(^|\.)airbnb\.[a-z.]+$/.test(url.hostname)) return undefined;
    return /^\/rooms\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1];
  } catch {
    return undefined;
  }
}

@Injectable()
export class MailLodgingService {
  private readonly logger = new Logger(MailLodgingService.name);

  constructor(private readonly env: RuntimeEnvService) {}

  async enrich(item: BookingImportPreviewItem, venue: PlaceCreateInput): Promise<PlaceCreateInput> {
    const key = this.env.env().integrations.serpApiKey;
    if (item.type !== 'hotel' || !key) return venue;
    try {
      const listingId = roomId(venue.website);
      const airbnb = listingId !== undefined || /airbnb/i.test(`${venue.name} ${venue.website ?? ''}`);
      if (airbnb && !listingId) return venue;
      if (!airbnb && (venue.lat == null || venue.lng == null)) return venue;
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const nextDay = new Date(tomorrow);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const parameters = airbnb
        ? { engine: 'airbnb', q: `${venue.name} ${venue.address ?? ''}` }
        : {
            engine: 'google_hotels',
            q: `${venue.name} ${venue.address ?? ''}`,
            check_in_date: tomorrow.toISOString().slice(0, 10),
            check_out_date: nextDay.toISOString().slice(0, 10),
          };
      const data = await this.search(parameters, key);
      const candidates = airbnb ? (data.organic_results ?? []) : (data.properties ?? []);
      const matches = candidates.filter((property) => {
        if (airbnb) return property.listing_id === listingId;
        const position = property.gps_coordinates;
        if (!position || venue.lat == null || venue.lng == null || !property.name) return false;
        const latitudeDistance = (position.latitude - venue.lat) * 111;
        const longitudeDistance = (position.longitude - venue.lng) * 111 * Math.cos((venue.lat * Math.PI) / 180);
        return (
          normalized(property.name) === normalized(venue.name) && Math.hypot(latitudeDistance, longitudeDistance) < 1
        );
      });
      if (matches.length !== 1) return venue;
      const property = matches[0];
      const pictures = [
        property.thumbnail,
        ...(property.images ?? []).map((image) =>
          typeof image === 'string' ? image : (image.original_image ?? image.thumbnail),
        ),
      ];
      let image = pictures.map(imageUrl).find((value) => value !== undefined);
      if (!image && !airbnb && property.property_token) {
        const photos = await this.search(
          { engine: 'google_hotels_photos', property_token: property.property_token },
          key,
        );
        image = photos.sections
          ?.flatMap((section) => section.photos ?? [])
          .map((photo) => imageUrl(photo.photo_url) ?? imageUrl(photo.thumbnail_url))
          .find((value) => value !== undefined);
      }
      return { ...venue, ...(image ? { image_url: image } : {}) };
    } catch {
      this.logger.warn('Lodging enrichment unavailable; retaining email venue details');
      return venue;
    }
  }

  private async search(parameters: Record<string, string>, key: string) {
    const query = new URLSearchParams({ ...parameters, api_key: key, hl: 'en' });
    const response = await safeFetch(`https://serpapi.com/search.json?${query}`, undefined, {
      timeoutMs: 10000,
      maxBytes: 2 * 1024 * 1024,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Lodging provider request failed');
    }
    const data = responseSchema.parse(await readCappedJson<unknown>(response, 2 * 1024 * 1024));
    if (data.error) throw new Error('Lodging provider rejected search');
    return data;
  }
}
