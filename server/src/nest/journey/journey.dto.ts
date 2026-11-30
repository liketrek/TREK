import {
  journeyAddTripRequestSchema,
  journeyContributorRequestSchema,
  journeyContributorUpdateRequestSchema,
  journeyCreateRequestSchema,
  journeyEntriesFromPhotosCreateRequestSchema,
  journeyEntriesFromPhotosPreviewRequestSchema,
  journeyEntryCreateRequestSchema,
  journeyEntryPhotoUploadRequestSchema,
  journeyEntryUpdateRequestSchema,
  journeyGalleryPhotoUploadRequestSchema,
  journeyGalleryVideoRequestSchema,
  journeyLinkPhotoRequestSchema,
  journeyPhotoUpdateRequestSchema,
  journeyPhotosMoveRequestSchema,
  journeyPreferencesRequestSchema,
  journeyProviderPhotosRequestSchema,
  journeyPublicUnlockRequestSchema,
  journeyReorderEntriesRequestSchema,
  journeyReorderEntryPhotosRequestSchema,
  journeyShareLinkRequestSchema,
  journeyUpdateRequestSchema,
  bookSaveRequestSchema,
} from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

/**
 * Server-side createZodDto wrappers over the @trek/shared journey contracts.
 * The global ZodValidationPipe (APP_PIPE in app.module.ts) validates any @Body()
 * parameter typed with one of these classes by metatype — the Zod schemas in
 * shared/ remain the single source of truth for the wire contract.
 *
 * The schemas behind them are deliberately permissive, and the bespoke 400s stay
 * in the controller: eight of these handlers answer with their own message
 * ('Title is required', 'trip_id required', 'provider and asset_id required',
 * 'journey_photo_id required', 'entry_date is required', 'user_id required'),
 * and those bodies are pinned. A guard-tight schema would have the pipe answer
 * first, with a different body — a client-visible change, not a refactor.
 *
 * These sixteen routes were the largest block in
 * common/body-contract-allow-list.ts; the boot gate throws on stale entries, so
 * they were removed in the same change.
 */
export class JourneyCreateDto extends createZodDto(journeyCreateRequestSchema) {}
export class JourneyUpdateDto extends createZodDto(journeyUpdateRequestSchema) {}
export class JourneyAddTripDto extends createZodDto(journeyAddTripRequestSchema) {}
export class JourneyEntryCreateDto extends createZodDto(journeyEntryCreateRequestSchema) {}
export class JourneyEntryUpdateDto extends createZodDto(journeyEntryUpdateRequestSchema) {}
export class JourneyReorderEntriesDto extends createZodDto(journeyReorderEntriesRequestSchema) {}
export class JourneyReorderEntryPhotosDto extends createZodDto(journeyReorderEntryPhotosRequestSchema) {}
export class JourneyContributorAddDto extends createZodDto(journeyContributorRequestSchema) {}
export class JourneyContributorUpdateDto extends createZodDto(journeyContributorUpdateRequestSchema) {}
export class JourneyPreferencesDto extends createZodDto(journeyPreferencesRequestSchema) {}
export class JourneyShareLinkDto extends createZodDto(journeyShareLinkRequestSchema) {}
/** The password a reader typed for a protected public link (#2553): strict, a new route. */
export class JourneyPublicUnlockDto extends createZodDto(journeyPublicUnlockRequestSchema) {}
export class JourneyProviderPhotosDto extends createZodDto(journeyProviderPhotosRequestSchema) {}
export class JourneyLinkPhotoDto extends createZodDto(journeyLinkPhotoRequestSchema) {}
export class JourneyPhotoUpdateDto extends createZodDto(journeyPhotoUpdateRequestSchema) {}
/** Photos of an entry moved to another entry: strict, a new route with nothing older to keep answering. */
export class JourneyPhotosMoveDto extends createZodDto(journeyPhotosMoveRequestSchema) {}
export class JourneyEntryPhotoUploadDto extends createZodDto(journeyEntryPhotoUploadRequestSchema) {}
export class JourneyGalleryPhotoUploadDto extends createZodDto(journeyGalleryPhotoUploadRequestSchema.default({})) {}
export class JourneyGalleryVideoDto extends createZodDto(journeyGalleryVideoRequestSchema) {}
/** Draft entries from gallery photos (#1920): strict, new routes with nothing older to keep answering. */
export class JourneyEntriesFromPhotosPreviewDto extends createZodDto(journeyEntriesFromPhotosPreviewRequestSchema) {}
export class JourneyEntriesFromPhotosCreateDto extends createZodDto(journeyEntriesFromPhotosCreateRequestSchema) {}

/** A Studio book save — the whole document, plus the version it was made against. */
export class BookSaveDto extends createZodDto(bookSaveRequestSchema) {}
