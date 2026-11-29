import { placeHistoryQuerySchema } from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class PlaceHistoryQueryDto extends createZodDto(placeHistoryQuerySchema) {}
