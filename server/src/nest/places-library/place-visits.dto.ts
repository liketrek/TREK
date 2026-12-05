import { placeVisitsForPlaceQuerySchema, placeVisitsListQuerySchema } from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class PlaceVisitsForPlaceQueryDto extends createZodDto(placeVisitsForPlaceQuerySchema) {}
export class PlaceVisitsListQueryDto extends createZodDto(placeVisitsListQuerySchema) {}
