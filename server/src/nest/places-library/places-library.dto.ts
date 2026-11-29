import { placesLibraryQuerySchema } from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class PlacesLibraryQueryDto extends createZodDto(placesLibraryQuerySchema) {}
