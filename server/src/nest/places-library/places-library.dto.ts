import {
  placeRatingRequestSchema,
  placesLibraryDuplicatesQuerySchema,
  placesLibraryQuerySchema,
  placesLibraryLinkRequestSchema,
  placesLibraryMergeRequestSchema,
  placesLibraryPairRequestSchema,
  placesLibraryRateRequestSchema,
  placesLibraryUnlinkRequestSchema,
  placesLibraryUnrateQuerySchema,
} from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

export class PlacesLibraryQueryDto extends createZodDto(placesLibraryQuerySchema) {}

export class PlacesLibraryLinkDto extends createZodDto(placesLibraryLinkRequestSchema) {}
export class PlacesLibraryUnlinkDto extends createZodDto(placesLibraryUnlinkRequestSchema) {}
export class PlacesLibraryDuplicatesQueryDto extends createZodDto(placesLibraryDuplicatesQuerySchema) {}
export class PlacesLibraryPairDto extends createZodDto(placesLibraryPairRequestSchema) {}
export class PlacesLibraryMergeDto extends createZodDto(placesLibraryMergeRequestSchema) {}

/** A vote on one copy of a place, cast where it lives (a saved place, a trip place): 1 to 5 stars. */
export class PlaceRatingDto extends createZodDto(placeRatingRequestSchema) {}
export class PlacesLibraryRateDto extends createZodDto(placesLibraryRateRequestSchema) {}
export class PlacesLibraryUnrateQueryDto extends createZodDto(placesLibraryUnrateQuerySchema) {}
