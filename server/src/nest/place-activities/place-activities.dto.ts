import { savedPlaceActivityLinkRequestSchema, tripPlaceActivityLinkRequestSchema } from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class TripPlaceActivityLinkDto extends createZodDto(tripPlaceActivityLinkRequestSchema) {}

export class SavedPlaceActivityLinkDto extends createZodDto(savedPlaceActivityLinkRequestSchema) {}
