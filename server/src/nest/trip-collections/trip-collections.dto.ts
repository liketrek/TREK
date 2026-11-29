import { tripCollectionLinkRequestSchema } from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class TripCollectionLinkDto extends createZodDto(tripCollectionLinkRequestSchema) {}
