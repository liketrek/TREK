import { JourneyEntries } from '../../db/entities/JourneyEntries.entity';
import { JourneyEntryPhotos } from '../../db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../db/entities/JourneyPhotos.entity';
import { JourneyShareTokens } from '../../db/entities/JourneyShareTokens.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import type { JourneyEntriesRepository } from '../../db/repositories/JourneyEntries.repository';
import type {
  JourneyEntryPhotosRepository,
  JourneyPublicEntryPhotoRow,
} from '../../db/repositories/JourneyEntryPhotos.repository';
import type { JourneyPhotosRepository } from '../../db/repositories/JourneyPhotos.repository';
import type {
  JourneyShareLinkFlagsRow,
  JourneyShareProtection,
  JourneyShareTokenRow,
  JourneyShareTokensRepository,
} from '../../db/repositories/JourneyShareTokens.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import { dbNow, utcSuffix } from '../../db/types';
import { logWarn } from '../audit/audit-log.logger';
import { DomainError } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { SettingsService } from '../settings/settings.service';
import { JourneyDomainService } from './journey-domain.service';
import { decodeEntryRow } from './journey-entry-row';
import { publicMapEntry, publicPhoto, publicTimelineEntry } from './journey-public-payload';
import {
  checkSharePassword,
  hashSharePassword,
  proofUnlocks,
  shareLinkExpired,
  unlockProof,
  viewKey,
} from './journey-share-access';
import { JourneyShareViewStore } from './journey-share-views.store';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import { JOURNEY_PUBLIC_ERROR_CODES, type JourneyPublicEntry, type JourneyPublicResponse } from '@trek/shared';

import crypto from 'crypto';

interface JourneySharePermissions {
  share_timeline?: boolean;
  share_gallery?: boolean;
  share_map?: boolean;
  /** Read the journey newest-first, like a blog, rather than in trip order. */
  newest_first?: boolean;
  /** The trips' plan on the shared map (JRN-04); off unless asked for. */
  share_plan?: boolean;
  /** The recorded days on the shared map (JRN-04); off unless asked for. */
  share_recordings?: boolean;
  /** A new password, or null to take it off; left out keeps the current one (#2553). */
  password?: string | null;
  /** When the link stops working (ISO), or null for never; left out keeps the current one. */
  expires_at?: string | null;
  /** Readers without an account may comment through the link (#1702); left out keeps it. */
  allow_comments?: boolean;
  /** Readers may follow the link by email (#1669); left out keeps it. */
  allow_subscriptions?: boolean;
}

interface JourneyShareTokenInfo {
  token: string;
  created_at: string | null;
  share_timeline: boolean;
  share_gallery: boolean;
  share_map: boolean;
  newest_first: boolean;
  share_plan: boolean;
  share_recordings: boolean;
  has_password: boolean;
  expires_at: string | null;
  view_count: number;
  last_viewed_at: string | null;
  allow_comments: boolean;
  allow_subscriptions: boolean;
}

const NO_PROTECTION: JourneyShareProtection = { password_hash: null, password_version: 0, expires_at: null };

/**
 * The password and expiry a save leaves on a link: what it was given, and what
 * the link had for whatever it was not given, like the flags. Setting or
 * taking off the password raises its version, which signs every reader who
 * unlocked the old one out again.
 */
function resolveProtection(
  existing: Pick<JourneyShareLinkFlagsRow, 'password_hash' | 'password_version' | 'expires_at'>,
  permissions: JourneySharePermissions,
  newHash: string | null | undefined,
): JourneyShareProtection {
  const passwordGiven = newHash !== undefined;
  let expiresAt = existing.expires_at;
  if (permissions.expires_at === null) expiresAt = null;
  else if (permissions.expires_at !== undefined) expiresAt = dbNow(new Date(permissions.expires_at));
  return {
    password_hash: passwordGiven ? newHash : existing.password_hash,
    password_version: passwordGiven ? existing.password_version + 1 : existing.password_version,
    expires_at: expiresAt,
  };
}

/** The hash a save asks for: undefined keeps the current password, null takes it off. */
function hashFor(password: string | null | undefined): Promise<string | null | undefined> {
  if (password === undefined || password === null) return Promise.resolve(password);
  return hashSharePassword(password);
}

/**
 * Public share links for a journey: minting the token, validating it for a
 * photo or a provider asset, and the read-only public view.
 *
 * Folded 1:1 from services/journeyShareService.ts. It injects
 * JourneyDomainService for the owner check — the two files could never be split
 * because that check lives there.
 */
@Injectable()
export class JourneyShareService {
  constructor(
    private readonly journey: JourneyDomainService,
    private readonly settings: SettingsService,
    @InjectRepository(JourneyShareTokens) private readonly shareTokensRepo: JourneyShareTokensRepository,
    // JS8/JS12's unscoped `SELECT * FROM journeys WHERE id = ?` reuses Task 1's
    // already-stable `JourneysRepository.findById` (the JG5 dup group) rather
    // than a second, hand-kept copy of the same statement.
    @InjectRepository(Journeys) private readonly journeysRepo: JourneysRepository,
    // Fix-wave additions (task-5-review.md):
    // - `uow` (L1): `createOrUpdateJourneyShareLink`'s existing-link read and
    //   its insert are separate awaits now, so two concurrent first-creates
    //   for the same journey could both read "no link yet" and both insert —
    //   the second hits `UNIQUE(journey_id)` and 500s instead of returning
    //   `{created:false}` like the legacy synchronous path always did.
    // - `photosRepo` (L2): `getPublicJourney`'s gallery read (JS15) reuses
    //   `JourneyPhotosRepository.galleryRead` instead of carrying its own
    //   byte-identical copy of the ORDER BY builder and the gallery query.
    private readonly uow: UnitOfWork,
    @InjectRepository(JourneyPhotos) private readonly photosRepo: JourneyPhotosRepository,
    // Plan 4 Task 8b constructor-ripple: JS7/JS10 (`photosRepo`, above) and
    // JS13/JS14 (`entriesRepo`/`entryPhotosRepo`, below) relocated off
    // `JourneyShareTokensRepository`'s own fallback stub onto their natural
    // home repositories — both already registered in `journey-domain.module
    // .ts`'s `forFeature` array for `JourneyDomainService`'s own use, no
    // module change needed.
    @InjectRepository(JourneyEntries) private readonly entriesRepo: JourneyEntriesRepository,
    @InjectRepository(JourneyEntryPhotos) private readonly entryPhotosRepo: JourneyEntryPhotosRepository,
    // Which readers already opened a link today, so each is counted once a day.
    private readonly views: JourneyShareViewStore,
  ) {}

  async createOrUpdateJourneyShareLink(
    journeyId: number,
    createdBy: number,
    permissions: JourneySharePermissions,
  ): Promise<{ token: string; created: boolean } | null> {
    // Public sharing is an owner-only action — editors/viewers must not be
    // able to publish the journey or change which screens are shared.
    if (!(await this.journey.isOwner(journeyId, createdBy))) return null;

    // Hashed before the transaction: bcrypt takes a noticeable moment on
    // purpose, and the transaction holds the database's write lock.
    const newHash = await hashFor(permissions.password);

    // L1 (rule 11/24) — the existing-link read and the insert below are
    // separate awaits, so two concurrent first-creates for the same journey
    // could both read "no link yet" and both try to insert: the loser hits
    // `UNIQUE(journey_id)` and throws (a 500 over HTTP) instead of the
    // legacy's `{created:false}` outcome. Wrapped whole, DB-only, same fix
    // as M1: the mutex serializes the second caller's read behind the
    // first's commit, so it finds the row the first just created and takes
    // the UPDATE branch instead, exactly like the synchronous legacy path.
    return this.uow.transactional(async () => {
      // JS1 — `JourneyShareTokensRepository.findFlagsByJourneyId`.
      const existing = await this.shareTokensRepo.findFlagsByJourneyId(journeyId);

      if (existing) {
        // An update only changes the flags it was actually given. Falling back to
        // the create-time defaults here would silently re-publish a gallery or map
        // the owner had switched off, at the unchanged token.
        const share_timeline = permissions.share_timeline ?? !!existing.share_timeline;
        const share_gallery = permissions.share_gallery ?? !!existing.share_gallery;
        const share_map = permissions.share_map ?? !!existing.share_map;
        const newest_first = permissions.newest_first ?? !!existing.newest_first;
        const share_plan = permissions.share_plan ?? !!existing.share_plan;
        const share_recordings = permissions.share_recordings ?? !!existing.share_recordings;
        const allow_comments = permissions.allow_comments ?? !!existing.allow_comments;
        const allow_subscriptions = permissions.allow_subscriptions ?? !!existing.allow_subscriptions;
        // JS2 — the SERVICE resolves the final value of every flag (above); the
        // repository writes exactly those already-resolved booleans, a plain
        // UPDATE, not a presence-sentinel one.
        await this.shareTokensRepo.updateFlags(journeyId, {
          share_timeline: share_timeline ? 1 : 0,
          share_gallery: share_gallery ? 1 : 0,
          share_map: share_map ? 1 : 0,
          newest_first: newest_first ? 1 : 0,
          share_plan: share_plan ? 1 : 0,
          share_recordings: share_recordings ? 1 : 0,
          allow_comments: allow_comments ? 1 : 0,
          allow_subscriptions: allow_subscriptions ? 1 : 0,
        });
        // The same "keep what was not given" rule for the password and the
        // expiry: saving a switch never takes either off.
        if (newHash !== undefined || permissions.expires_at !== undefined) {
          await this.shareTokensRepo.updateProtection(journeyId, resolveProtection(existing, permissions, newHash));
        }
        return { token: existing.token, created: false };
      }

      const {
        share_timeline = true,
        share_gallery = true,
        share_map = true,
        newest_first = false,
        share_plan = false,
        share_recordings = false,
        allow_comments = false,
        allow_subscriptions = false,
      } = permissions;

      const token = crypto.randomBytes(24).toString('base64url');
      // JS3.
      await this.shareTokensRepo.insertLink(
        journeyId,
        token,
        createdBy,
        {
          share_timeline: share_timeline ? 1 : 0,
          share_gallery: share_gallery ? 1 : 0,
          share_map: share_map ? 1 : 0,
          newest_first: newest_first ? 1 : 0,
          share_plan: share_plan ? 1 : 0,
          share_recordings: share_recordings ? 1 : 0,
          allow_comments: allow_comments ? 1 : 0,
          allow_subscriptions: allow_subscriptions ? 1 : 0,
        },
        resolveProtection(NO_PROTECTION, permissions, newHash),
      );
      return { token, created: true };
    });
  }

  /**
   * Read the link on behalf of a user. Owner only, the same check create and
   * delete take: the token is the whole credential and it keeps working after a
   * contributor is removed, so handing it out is handing out the journey.
   *
   * The refusal is its own answer rather than a null link, because those two
   * mean opposite things to the caller — a published journey that reads as
   * unpublished puts a "create link" button in front of somebody it will then
   * refuse. Both the REST route and the MCP tool read the link through here.
   */
  async readJourneyShareLink(
    journeyId: number,
    userId: number,
  ): Promise<{ allowed: false } | { allowed: true; link: JourneyShareTokenInfo | null }> {
    if (!(await this.journey.isOwner(journeyId, userId))) return { allowed: false };
    return { allowed: true, link: await this.getJourneyShareLink(journeyId) };
  }

  async getJourneyShareLink(journeyId: number): Promise<JourneyShareTokenInfo | null> {
    // JS4.
    const row = await this.shareTokensRepo.findByJourneyId(journeyId);
    if (!row) return null;
    return {
      token: row.token,
      created_at: row.created_at,
      share_timeline: !!row.share_timeline,
      share_gallery: !!row.share_gallery,
      share_map: !!row.share_map,
      newest_first: !!row.newest_first,
      share_plan: !!row.share_plan,
      share_recordings: !!row.share_recordings,
      // Whether there is a password, never the hash: the owner sets a new one
      // rather than reading the old one back.
      has_password: !!row.password_hash,
      expires_at: utcSuffix(row.expires_at),
      view_count: row.view_count,
      last_viewed_at: utcSuffix(row.last_viewed_at),
      allow_comments: !!row.allow_comments,
      allow_subscriptions: !!row.allow_subscriptions,
    };
  }

  async deleteJourneyShareLink(journeyId: number, userId: number): Promise<boolean> {
    if (!(await this.journey.isOwner(journeyId, userId))) return false;
    // JS5.
    await this.shareTokensRepo.deleteByJourneyId(journeyId);
    return true;
  }

  /**
   * The gate in front of every public route of a link (#2553): it exists, it
   * has not run out, and when it has a password, the browser holds the proof
   * of having typed it. Refuses with 404 for an unknown token (as every public
   * route always has), 410 for an expired link and 401 for a locked one, each
   * with its own `code` so the page knows what to show.
   *
   * The expiry is checked first: a link that is gone stays gone whatever
   * password a reader knows.
   */
  async assertPublicAccess(token: string, proof: string | undefined): Promise<JourneyShareTokenRow> {
    const row = await this.openLink(token);
    if (row.password_hash && !proofUnlocks(token, row.password_version, proof)) {
      throw new DomainError(401, 'Password required', {
        details: { code: JOURNEY_PUBLIC_ERROR_CODES.locked },
      });
    }
    return row;
  }

  /**
   * A reader typed the link's password. Answers the proof their browser keeps
   * (the caller puts it in the link's cookie), or null for a link that has no
   * password, where there is nothing to unlock. A wrong password is a 401 with
   * its own `code`; an unknown or expired link refuses as the reads do.
   */
  async unlockPublicLink(token: string, password: string): Promise<{ proof: string; expiresAt: string | null } | null> {
    const row = await this.openLink(token);
    if (!row.password_hash) return null;
    if (!(await checkSharePassword(password, row.password_hash))) {
      throw new DomainError(401, 'Wrong password', {
        details: { code: JOURNEY_PUBLIC_ERROR_CODES.denied },
      });
    }
    return { proof: unlockProof(token, row.password_version), expiresAt: row.expires_at };
  }

  /** The link a public request names, refused when there is none (404) or it ran out (410). */
  private async openLink(token: string): Promise<JourneyShareTokenRow> {
    const row = await this.shareTokensRepo.findByToken(token);
    if (!row) throw new DomainError(404, 'Not found');
    if (shareLinkExpired(row.expires_at)) {
      throw new DomainError(410, 'This link has expired', {
        details: { code: JOURNEY_PUBLIC_ERROR_CODES.expired },
      });
    }
    return row;
  }

  async validateShareTokenForPhoto(
    token: string,
    photoId: number,
  ): Promise<{ journeyId: number; ownerId: number } | null> {
    // JS6 — exact-match token lookup, no LIKE/COLLATE (R4).
    const row = await this.shareTokensRepo.findAccessByToken(token);
    if (!row) return null;
    // Photos only ever surface (inline or in the gallery) when share_gallery is on,
    // so the byte proxy must honour the flag server-side too — the JSON payload
    // already strips photos when it is off. Enumerable photo ids otherwise stay
    // fetchable after the owner disables the gallery.
    if (!row.share_gallery) return null;
    // JS7 (Plan 4 Task 8b: relocated to `JourneyPhotosRepository`).
    const photo = await this.photosRepo.findGalleryPhotoForValidation(photoId, row.journey_id);
    if (!photo) return null;
    // JS8 — reuses `JourneysRepository.findById` (JG5's dup group), no
    // `canAccessJourney` involved: public means public.
    const journey = await this.journeysRepo.findById(row.journey_id);
    return journey ? { journeyId: row.journey_id, ownerId: photo.owner_id || journey.user_id } : null;
  }

  async validateShareTokenForAsset(token: string, assetId: string): Promise<{ ownerId: number } | null> {
    // JS9 — exact-match token lookup, no LIKE/COLLATE (R4).
    const row = await this.shareTokensRepo.findAccessByToken(token);
    if (!row) return null;
    // Same as the unified photo proxy: no asset bytes leave the host unless the
    // owner shared the gallery.
    if (!row.share_gallery) return null;
    // JS10 (Plan 4 Task 8b: relocated to `JourneyPhotosRepository`) —
    // security-critical: whose provider credentials get tried must never
    // come from a number an anonymous caller put in the URL. Only this join
    // resolves `ownerId`; a caller-supplied value never reaches it.
    const photo = await this.photosRepo.findAssetForValidation(assetId, row.journey_id);
    // Only resolve assets that actually belong to this shared journey.
    if (!photo) return null;
    // trek_photos.owner_id can be NULL. The journey's owner is the fallback, the
    // same one the photo proxy uses.
    return { ownerId: photo.owner_id || photo.journey_owner_id };
  }

  /**
   * The shared journey. `viewer` (address and browser, see `viewerOf`) is who
   * opened it, for the owner's view count; left out, nothing is counted.
   * `canMail` says whether the instance can send mail at all: a reader is only
   * offered to follow the link by email when it can (#1669).
   */
  async getPublicJourney(
    token: string,
    viewer?: string,
    options: { canMail?: boolean } = {},
  ): Promise<JourneyPublicResponse | null> {
    // JS11 — exact-match token lookup, no LIKE/COLLATE (R4).
    const row = await this.shareTokensRepo.findByToken(token);
    if (!row) return null;

    // JS12 — reuses `JourneysRepository.findById`, same as JS8.
    const journey = await this.journeysRepo.findById(row.journey_id);
    if (!journey) return null;

    if (viewer !== undefined) await this.countView(row.id, viewer);

    // Entries with photos — JS13 (Plan 4 Task 8b: relocated to `JourneyEntriesRepository`).
    const entries = await this.entriesRepo.listPublicEntries(row.journey_id);

    // JS14 (Plan 4 Task 8b: relocated to `JourneyEntryPhotosRepository`, dedupe against `JP_COLUMNS`).
    const photos = await this.entryPhotosRepo.listForPublicJourney(row.journey_id);

    const photosByEntry: Record<number, JourneyPublicEntryPhotoRow[]> = {};
    for (const p of photos) {
      (photosByEntry[p.entry_id] ||= []).push(p);
    }

    // JS15 (R1's second `GALLERY_CHRONOLOGICAL_ORDER` site) — L2: reuses
    // `JourneyPhotosRepository.galleryRead` (same `GALLERY_COLUMNS`, same
    // ORDER BY) rather than a second, hand-kept copy of the same query.
    // A photo whose every entry is a draft stays off the public page (#696).
    const gallery = await this.photosRepo.galleryRead(row.journey_id, { hideDraftOnly: true });

    // Stats are derived from the full data so the overview pills stay accurate
    // even when a section is hidden.
    const stats = {
      entries: entries.length,
      photos: gallery.length,
      places: new Set(entries.filter((e) => e.location_name).map((e) => e.location_name)).size,
    };

    const shareTimeline = !!row.share_timeline;
    const shareGallery = !!row.share_gallery;
    const shareMap = !!row.share_map;

    // Honour the share flags server-side so the API only returns the sections the
    // owner enabled (the client gates these too, but it must not rely on that).
    // Every entry and photo is built field by field (journey-public-payload.ts):
    // a spread row sent storage keys and author ids to anyone with the link.
    let publicEntries: JourneyPublicEntry[] = [];
    if (shareTimeline) {
      publicEntries = entries.map((e) =>
        publicTimelineEntry(decodeEntryRow(e), photosByEntry[e.id] || [], { map: shareMap, gallery: shareGallery }),
      );
    } else if (shareMap) {
      // Map-only share: just enough to plot markers, no story/photos/mood.
      publicEntries = entries.map((e) => publicMapEntry(decodeEntryRow(e)));
    }

    // Same reason as the trip share payload: CARTO watermarks every tile fetched
    // without a key (#2054) and the public journey map has no logged-in user to
    // read one from, so the owner's key travels with it. Only a valid share token
    // gets this far. getUserSettings composes the owner's own value, the admin
    // instance default and the managed-instance key in that order; carto_api_key is
    // encrypted at rest but deliberately unmasked, since it is useless until it
    // reaches a browser.
    const ownerCartoKey = (await this.settings.getUserSettings(journey.user_id))['carto_api_key'];
    const cartoApiKey = typeof ownerCartoKey === 'string' ? ownerCartoKey.trim() : '';

    return {
      journey: {
        title: journey.title,
        subtitle: journey.subtitle ?? null,
        cover_image: journey.cover_image ?? null,
        status: journey.status ?? null,
        // The three "this journey does not use that field" switches. A public
        // reader was getting mood and weather chips on a journey that had them
        // turned off, because the phone card reads these and they were not here
        // to read: undefined never equals 0, so both always looked switched on.
        show_verdict: journey.show_verdict ? 1 : 0,
        show_mood: journey.show_mood ? 1 : 0,
        show_weather: journey.show_weather ? 1 : 0,
      },
      entries: publicEntries,
      // A photo now carries the coordinates it was taken at, which is a location the
      // owner never typed and may not expect to publish. It follows share_map, the
      // same switch the entry coordinates follow — otherwise a gallery-only share
      // would hand out places the map was deliberately turned off for.
      gallery: shareGallery ? gallery.map((p) => publicPhoto(p, shareMap)) : [],
      stats,
      cartoApiKey,
      permissions: {
        share_timeline: shareTimeline,
        share_gallery: shareGallery,
        share_map: shareMap,
        newest_first: !!row.newest_first,
      },
      // What a reader may do besides reading (#1702, #1669). Comments sit under
      // the timeline's entries, so they need the timeline shared.
      interaction: {
        comments: !!row.allow_comments && shareTimeline,
        subscribe: !!row.allow_subscriptions && options.canMail === true,
      },
    };
  }

  /**
   * One reader opened the link: count them once a day (#2959, #2553). Only the
   * payload read counts, never a photo or the map layers it pulls in after.
   *
   * This is the one write a public GET makes, and it is deliberately one that
   * cannot change what anybody reads. A count that fails is logged and the
   * reader still gets the journey.
   *
   * @txStandalone a counter bumped in one statement, independent of the read around it.
   */
  private async countView(linkId: number, viewer: string): Promise<void> {
    try {
      if (!(await this.views.firstToday(viewKey(linkId, viewer), new Date()))) return;
      await this.shareTokensRepo.recordView(linkId);
    } catch (err) {
      logWarn(`[journey-share] the view of link ${linkId} could not be counted: ${(err as Error).message}`);
    }
  }
}
