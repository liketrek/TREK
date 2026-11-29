import {
  placesLibraryBulkTagsRequestSchema,
  placesLibraryDuplicatesQuerySchema,
  placesLibraryEntryTagsRequestSchema,
  placesLibraryQuerySchema,
  placesLibraryLinkRequestSchema,
  placesLibraryMergeRequestSchema,
  placesLibraryPairRequestSchema,
  placesLibraryUnlinkRequestSchema,
} from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class PlacesLibraryQueryDto extends createZodDto(placesLibraryQuerySchema) {}

export class PlacesLibraryLinkDto extends createZodDto(placesLibraryLinkRequestSchema) {}
export class PlacesLibraryUnlinkDto extends createZodDto(placesLibraryUnlinkRequestSchema) {}
export class PlacesLibraryDuplicatesQueryDto extends createZodDto(placesLibraryDuplicatesQuerySchema) {}
export class PlacesLibraryPairDto extends createZodDto(placesLibraryPairRequestSchema) {}
export class PlacesLibraryMergeDto extends createZodDto(placesLibraryMergeRequestSchema) {}

/** PLC-21: the personal tags of one entry, and of several at once. */
export class PlacesLibraryEntryTagsDto extends createZodDto(placesLibraryEntryTagsRequestSchema) {}
export class PlacesLibraryBulkTagsDto extends createZodDto(placesLibraryBulkTagsRequestSchema) {}
