import { RuntimeEnvService } from '../../../../src/nest/app-config/runtime-env.service';
import { MailLodgingService } from '../../../../src/nest/mail-ingest/mail-lodging.service';
import { safeFetch } from '../../../../src/utils/ssrfGuard';
import { Test } from '@nestjs/testing';
import type { BookingImportPreviewItem } from '@trek/shared';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/utils/ssrfGuard', () => ({ safeFetch: vi.fn() }));
const booking: BookingImportPreviewItem = {
  type: 'hotel',
  title: 'Manila Hotel',
  source: { fileName: 'mail.eml', index: 0 },
};
const venue = { name: 'Manila Hotel', address: 'Manila', lat: 14.58, lng: 120.97 };

describe('mail lodging enrichment', () => {
  let service: MailLodgingService;
  let key: string | undefined;
  beforeEach(async () => {
    vi.resetAllMocks();
    key = 'test-provider-key';
    const module = await Test.createTestingModule({
      providers: [
        MailLodgingService,
        { provide: RuntimeEnvService, useValue: { env: () => ({ integrations: { serpApiKey: key } }) } },
      ],
    }).compile();
    service = module.get(MailLodgingService);
  });

  it('adds a matched hotel photo without changing email coordinates or dates', async () => {
    vi.mocked(safeFetch).mockResolvedValue(
      Response.json({
        properties: [
          {
            name: venue.name,
            gps_coordinates: { latitude: 14.581, longitude: 120.97 },
            images: [{ original_image: 'https://images.example/hotel.jpg' }],
            check_in_time: '15:00',
          },
        ],
      }),
    );
    expect(await service.enrich(booking, venue)).toEqual({ ...venue, image_url: 'https://images.example/hotel.jpg' });
    expect(booking.reservation_time).toBeUndefined();
  });

  it('rejects the same hotel name in another location and ambiguous matches', async () => {
    const property = {
      name: venue.name,
      gps_coordinates: { latitude: 14.58, longitude: 120.97 },
      thumbnail: 'https://images.example/hotel.jpg',
    };
    vi.mocked(safeFetch)
      .mockResolvedValueOnce(
        Response.json({ properties: [{ ...property, gps_coordinates: { latitude: 15.58, longitude: 120.97 } }] }),
      )
      .mockResolvedValueOnce(Response.json({ properties: [property, property] }));
    expect(await service.enrich(booking, venue)).toEqual(venue);
    expect(await service.enrich(booking, venue)).toEqual(venue);
  });

  it('requires the exact Airbnb room ID and preserves its private address', async () => {
    const stay = { ...venue, website: 'https://www.airbnb.com/rooms/12345' };
    vi.mocked(safeFetch).mockResolvedValue(
      Response.json({
        organic_results: [
          {
            listing_id: '12345',
            thumbnail: 'https://a0.muscache.com/photo.jpg',
            gps_coordinates: { latitude: 14.59, longitude: 120.98 },
          },
        ],
      }),
    );
    expect(await service.enrich(booking, stay)).toEqual({ ...stay, image_url: 'https://a0.muscache.com/photo.jpg' });
    expect(await service.enrich(booking, { ...venue, name: 'Airbnb stay' })).toEqual({ ...venue, name: 'Airbnb stay' });
    expect(safeFetch).toHaveBeenCalledTimes(1);
  });

  it('uses Google hotel photos only after a confident match', async () => {
    vi.mocked(safeFetch)
      .mockResolvedValueOnce(
        Response.json({
          properties: [
            {
              name: venue.name,
              gps_coordinates: { latitude: venue.lat, longitude: venue.lng },
              property_token: 'matched-token',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ sections: [{ photos: [{ photo_url: 'https://images.example/property.jpg' }] }] }),
      );
    expect((await service.enrich(booking, venue)).image_url).toBe('https://images.example/property.jpg');
    expect(String(vi.mocked(safeFetch).mock.calls[1][0])).toContain('engine=google_hotels_photos');
  });

  it('falls back when unconfigured, failed, invalid, or not lodging', async () => {
    key = undefined;
    expect(await service.enrich(booking, venue)).toEqual(venue);
    key = 'test-provider-key';
    expect(await service.enrich({ ...booking, type: 'flight' }, venue)).toEqual(venue);
    expect(safeFetch).not.toHaveBeenCalled();
    vi.mocked(safeFetch)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ properties: 'invalid' }));
    expect(await service.enrich(booking, venue)).toEqual(venue);
    expect(await service.enrich(booking, venue)).toEqual(venue);
  });
});
