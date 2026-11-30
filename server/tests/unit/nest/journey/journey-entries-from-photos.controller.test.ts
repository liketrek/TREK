/**
 * JourneyEntriesFromPhotosController (#1920): the routes of draft entries made
 * from gallery photos, their guards and what they hand the service.
 */
import 'reflect-metadata';

import { AddonGuard } from '../../../../src/nest/addons/addon.guard';
import { REQUIRE_ADDON } from '../../../../src/nest/addons/require-addon.decorator';
import { JwtAuthGuard } from '../../../../src/nest/auth-core/jwt-auth.guard';
import { JourneyEntriesFromPhotosController } from '../../../../src/nest/journey/journey-entries-from-photos.controller';
import type { JourneyEntriesFromPhotosService } from '../../../../src/nest/journey/journey-entries-from-photos.service';
import type { User } from '../../../../src/types';
import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { describe, expect, it, vi } from 'vitest';

const user = { id: 4 } as User;

describe('JourneyEntriesFromPhotosController', () => {
  it('JRNPHOTOS-CTL-001: sits behind the Journey addon before auth, both POSTs answering 200', () => {
    expect(Reflect.getMetadata(PATH_METADATA, JourneyEntriesFromPhotosController)).toBe(
      'api/journeys/:id/entries/from-photos',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, JourneyEntriesFromPhotosController)).toEqual([
      AddonGuard,
      JwtAuthGuard,
    ]);
    expect(Reflect.getMetadata(REQUIRE_ADDON, JourneyEntriesFromPhotosController)).toEqual({
      addonId: 'journey',
      label: 'Journey',
    });
    const routes = [
      ['preview', 'preview'],
      ['create', '/'],
    ] as const;
    for (const [handler, path] of routes) {
      const fn = JourneyEntriesFromPhotosController.prototype[handler];
      expect(Reflect.getMetadata(METHOD_METADATA, fn)).toBe(RequestMethod.POST);
      expect(Reflect.getMetadata(PATH_METADATA, fn)).toBe(path);
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, fn)).toBe(200);
    }
  });

  it('JRNPHOTOS-CTL-002: hands the caller, the journey, the body and the socket id to the service', async () => {
    const service = {
      preview: vi.fn(async () => ({ clusters: [], withoutCaptureTime: 0, maxGapMinutes: 180, maxDistanceKm: 20 })),
      create: vi.fn(async () => ({ entries: [], skippedPhotoIds: [7] })),
    };
    const controller = new JourneyEntriesFromPhotosController(service as unknown as JourneyEntriesFromPhotosService);

    expect(await controller.preview(user, 9, { lang: 'de' })).toEqual({
      clusters: [],
      withoutCaptureTime: 0,
      maxGapMinutes: 180,
      maxDistanceKm: 20,
    });
    expect(service.preview).toHaveBeenCalledExactlyOnceWith(4, 9, { lang: 'de' });

    const body = { groups: [{ photoIds: [7], title: 'Rialto' }] };
    expect(await controller.create(user, 9, body, 'sock-1')).toEqual({ entries: [], skippedPhotoIds: [7] });
    expect(service.create).toHaveBeenCalledExactlyOnceWith(4, 9, body, 'sock-1');
  });
});
