import { readEnv } from '../../app-config';
import { Photos } from '../../db/entities/Photos.entity';
import { ShareTokens } from '../../db/entities/ShareTokens.entity';
import { UserSessions } from '../../db/entities/UserSessions.entity';
import { Users } from '../../db/entities/Users.entity';
import type { PhotosRepository } from '../../db/repositories/Photos.repository';
import type { ShareTokensRepository } from '../../db/repositories/ShareTokens.repository';
import type { UserSessionsRepository } from '../../db/repositories/UserSessions.repository';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import { verifyJwtAndLoadUser } from '../auth-core/jwt-verify';
import { withRequestContext } from '../database/request-context';
import {
  answerRenditionPending,
  pendingOrNone,
  RENDITION_PENDING,
  RenditionPendingError,
  type PublicMediaService,
} from '../memories/public-media.service';
import { StorageService } from '../storage/storage.service';
import { StorageInvalidKeyError, StorageNotFoundError, type StorageCategory } from '../storage/storage.types';
import type { TripAccessService } from '../trip-membership/trip-access.service';
import { precompressedStatic } from './precompressed-static';
import type { EntityManager } from '@mikro-orm/core';

import express, { Request, Response, NextFunction } from 'express';
import path from 'node:path';

// Platform / transport routes extracted verbatim from createApp() (app.ts) so they can be
// mounted on either the legacy Express app or the NestJS Express instance (strangler A6/A8).
//
// IMPORTANT — path resolution: the original block lived in src/app.ts, where __dirname
// resolves to the directory of app.js (one level above the public anchor), so it used
// '../public'. This file lives three levels deeper (src/nest/platform/), so __dirname is
// three levels deeper too — hence '../../../public', which resolves to the EXACT same
// absolute path as before. (rootDir/outDir preserve the tree, so the offset holds in both
// source/test and compiled/dist execution.) The /uploads/* routes no longer anchor paths
// here at all: they address files as (category, name) through StorageService (slice 3).

export const PUBLIC_DIR = path.join(__dirname, '../../../public');

// File types the client build emits. No page of the app ends in one of these.
const BUILD_FILE_RE = /\.(?:m?js|css|map|wasm|webmanifest|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf)$/i;

/**
 * Whether a request asks for a file of the built client rather than a page of it.
 *
 * Such a request that the static handler could not answer is a file that does not
 * exist, and it must end in a 404. It used to get index.html like a page (#2524).
 * A tab still running the previous build asks for a chunk the update removed and
 * gets HTML with a 200, which the module loader rejects. Worse, a 200 is a success
 * to everything that caches: a service worker's precache stores the HTML under the
 * chunk's name and keeps reusing it in every later version that keeps the name,
 * and a reverse proxy that caches static files by extension hands it out as the
 * chunk. A 404 is refused by the precache and never stands in for the file.
 */
export function isBuildFilePath(pathname: string): boolean {
  return pathname.startsWith('/assets/') || BUILD_FILE_RE.test(pathname);
}

/**
 * The production answer to a GET that nothing else matched: index.html for a page
 * of the app, a plain 404 in the TREK envelope for a build file that is not there.
 * Shared by both fallback forms (applyPlatformSpa and SpaFallbackFilter).
 */
export function answerUnmatchedGet(req: Request, res: Response, message = 'Not Found'): void {
  if (isBuildFilePath(req.path)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: message });
    return;
  }
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  // Relative to root, so that send() checks only 'index.html' for dot segments. Given
  // the absolute path it refused an install living under a dot directory (a
  // ~/.local checkout, say) and every deep link came back as a 404.
  res.sendFile('index.html', { root: PUBLIC_DIR });
}

/**
 * What a public mount may serve and in which form: `allows` gates the name
 * (the journey mount refuses journey entry media), `rendition` names the
 * location-free copy to send instead of the stored object, or null when there
 * is none, which reads as a miss.
 */
interface PublicServing {
  allows?: (name: string) => Promise<boolean>;
  rendition: (name: string) => Promise<string | null>;
}

/**
 * express.static replacement for the four public /uploads mounts (storage
 * slice 3). Parity contract (spec §Serving): identical ETag / Last-Modified /
 * conditional-GET / Range / HEAD behavior — res.sendFile inside
 * storage.sendToResponse reads res.req, so the same send() machinery runs —
 * and every MISS (not-found, invalid key, dot segment, directory) calls
 * next() so the request falls through to the Nest router's standard 404
 * envelope, exactly like express.static's fallthrough. 412/416/5xx go to
 * next(err) with send's own http-errors — the same finalhandler path
 * express.static uses. With `serving`, the handler sends the location-free
 * copy it names instead of the object, and a name it refuses is a miss.
 */
export function storageStaticHandler(
  storage: StorageService,
  category: StorageCategory,
  serving?: PublicServing,
): express.RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    // serve-static fallthrough: non-GET/HEAD pass straight through (no 405).
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    // Inside an app.use mount req.path is the mount-stripped, query-free
    // pathname. Malformed percent-encoding falls through, matching
    // serve-static's silent fallthrough on send's 400 decode error.
    let decoded: string;
    try {
      decoded = decodeURIComponent(req.path);
    } catch {
      next();
      return;
    }
    const name = decoded.replace(/^\/+/, '');
    return resolveServedName(name, serving)
      .then((served) => (served === null ? next() : storage.sendToResponse(category, served, res)))
      .catch((err: unknown) => {
        if (err instanceof RenditionPendingError) {
          answerRenditionPending(res);
          return;
        }
        // MISS contract: unknown object, invalid key ('' at the mount root,
        // '..', dot segments, control chars) → Nest 404 envelope.
        if (err instanceof StorageNotFoundError || err instanceof StorageInvalidKeyError) {
          next();
          return;
        }
        const e = err as { status?: number; code?: string; syscall?: string };
        // stat→sendFile race (send 404) and directories: static falls through too.
        if (e.status === 404 || e.code === 'EISDIR') {
          next();
          return;
        }
        // Client gone / bytes already on the wire: nothing useful to send —
        // mirrors res.sendFile's own default callback (express response.js:454).
        if (e.code === 'ECONNABORTED' || e.syscall === 'write') return;
        next(err as Error);
      });
  };
}

/** The object name a static mount sends for `name`, or null for a miss. */
async function resolveServedName(name: string, serving: PublicServing | undefined): Promise<string | null> {
  if (!serving) return name;
  if (serving.allows && !(await serving.allows(name))) return null;
  return serving.rendition(name);
}

async function servePhoto(
  storage: StorageService,
  req: Request<{ filename: string }>,
  res: Response,
  users: UsersRepository,
  shareTokens: ShareTokensRepository,
  photos: PhotosRepository,
  sessions: UserSessionsRepository,
  publicMedia: PublicMediaService | undefined,
  tripAccess: TripAccessService | undefined,
): Promise<void> {
  const safeName = path.basename(req.params.filename);
  // Parity: after basename(), the old resolve()+startsWith guard could only
  // fire when the remaining segment was '..' — keep that exact 403.
  if (safeName === '..') {
    res.status(403).send('Forbidden');
    return;
  }
  // Existence is (and was) checked BEFORE auth — the 404-vs-401 order is
  // observable and pinned. Invalid keys ('.', dotfiles) read as a miss.
  if (!(await storage.exists('photos', safeName).catch(() => false))) {
    res.status(404).send('Not found');
    return;
  }
  const sendPhoto = (name = safeName) =>
    storage.sendToResponse('photos', name, res).catch((err: unknown) => {
      // exists→send delete race: same 404 text as the miss branch.
      if ((err instanceof StorageNotFoundError || err instanceof StorageInvalidKeyError) && !res.headersSent) {
        res.status(404).send('Not found');
        return;
      }
      throw err;
    });

  const authHeader = req.headers.authorization;
  const rawToken = (req.query.token as string) || (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null);
  if (!rawToken) {
    res.status(401).send('Authentication required');
    return;
  }

  // Every answer below is about the trip the photo belongs to. A stored
  // object without a photo row belongs to no trip, so nobody gets it.
  const photo = await photos.findTripIdByFilename(safeName);

  // JWT session path (with pv check): a session proves who is asking, the
  // trip decides whether they may see it. The owner and the members get the
  // stored photo; any other session gets the same 404 as a photo that is not
  // there. Requests without a session still see the 404-vs-401 order above.
  const user = await verifyJwtAndLoadUser(rawToken, users, sessions);
  if (user) {
    const allowed = photo && tripAccess ? await tripAccess.findAccessible(photo.trip_id, user.id) : undefined;
    if (!allowed) {
      res.status(404).send('Not found');
      return;
    }
    return sendPhoto();
  }

  // Share-token path: require the token to cover the exact trip the
  // photo belongs to. Expired tokens fall through to 401.
  if (!photo) {
    res.status(401).send('Authentication required');
    return;
  }
  const share = await shareTokens.findTripIdByToken(rawToken);
  if (!share || share.trip_id !== photo.trip_id) {
    res.status(401).send('Authentication required');
    return;
  }
  // A share link is no account: it gets the copy without the location, and a
  // photo that cannot be cleaned is not sent at all (fail closed, also when no
  // PublicMediaService was wired).
  const rendition = publicMedia ? await publicMedia.renditionFor('photos', safeName).catch(pendingOrNone) : null;
  if (rendition === RENDITION_PENDING) {
    answerRenditionPending(res);
    return;
  }
  if (!rendition) {
    res.status(404).send('Not found');
    return;
  }
  return sendPhoto(rendition);
}

/**
 * Static + guarded /uploads/* routes. Must be applied BEFORE the API route mounts
 * (identical to its original position near the top of createApp).
 *
 * `orm` (Plan 3b Task 0, D6/plan3b-sql-inventory.md §5/§6): `servePhoto` is
 * mounted here, on the raw Express instance, BEFORE `app.init()` — every
 * `/uploads/photos/*` request runs this handler entirely outside Nest's
 * per-request EntityManager fork, forever, not just during a boot window.
 * `verifyJwtAndLoadUser` (`jwt-verify.ts`, JV1) now reads `users` through
 * `UsersRepository` (Plan 3b Task 1) rather than the legacy `db` proxy — the
 * exact case Task 0's wrap was built for. The anonymous share-token fallback
 * (used when no JWT is present) now reads `share_tokens` through
 * `ShareTokensRepository.findTripIdByToken` the SAME way (Plan 3h Task 6, R1
 * — the plan's single highest-severity finding: this branch ran unconverted,
 * against the legacy `db` proxy, for three plans after the JWT half above
 * was fixed). The sibling `photos` table read (Plan 4 Task 1) now goes
 * through `PhotosRepository.findTripIdByFilename` the same way — its
 * `trip_id` MATCH against the converted `share` read is the handler's whole
 * authorization and is untouched, only the read itself moved off the legacy
 * `db` proxy. `orm.em.getRepository(Users)`, `orm.em.getRepository
 * (ShareTokens)` and `orm.em.getRepository(Photos)` are all resolved inside
 * the arrow passed to `withRequestContext` below: `orm.em` is the global,
 * context-resolving EntityManager, and MikroORM's repository object holds a
 * reference to that same proxy rather than a snapshot, so a query issued
 * through it later resolves whatever `AsyncLocalStorage` context is active
 * AT QUERY TIME — not at the moment `getRepository()` was called. What
 * actually gates this is `withRequestContext` wrapping the whole
 * `servePhoto(...)` call (every repository read included): removing the
 * wrapper entirely reproduces Task 0's `ValidationError: Using global
 * EntityManager instance...` (verified directly — mutation-proof in
 * `task-1-report.md`), exactly the failure `PHOTOCTX-002`/`SEAM-002` guard
 * against.
 *
 * Optional at the type level only, the same shape `TrekWsAdapter` uses for
 * its own D6 wrapper (`src/nest/realtime/trek-ws.adapter.ts`): `bootstrap.ts`
 * always passes the real `MikroORM` it already resolved. Fail-closed shape
 * per the Plan 3b Rulings — a request-time choke point THROWS when the ORM
 * is absent rather than running `servePhoto` unwrapped: the photo route
 * answers 500 through Express's error path (`next(err)`), the same shape the
 * WS adapter's message dispatch already uses (throw before calling the
 * handler at all, never a silent degrade).
 */
export function applyPlatformUploads(
  app: express.Application,
  storage: StorageService,
  orm?: { em: EntityManager },
  publicMedia?: PublicMediaService,
  tripAccess?: TripAccessService,
): void {
  // Static: avatars, covers, journey covers and place images.
  //
  // Security model (audit SEC-M9): these paths are unauthenticated by design,
  // because share-link trip cards, journey public pages and email-embedded
  // avatars load them without a session. Filenames are server-chosen UUID v4
  // (>122 bits), so nothing can be enumerated, but a URL that was seen once
  // keeps working, so two rules bound what it can hand out:
  //   - Every object goes out as its location-free copy (PublicMediaService:
  //     EXIF GPS, IPTC and XMP place fields and movie location atoms blanked,
  //     or a fresh re-encode of an image whose metadata cannot be cleaned),
  //     never as uploaded; only what can be neither is a 404.
  //   - /uploads/journey does not serve journey entry media (originals,
  //     posters, thumbs/) unless a journey uses it as its cover. Those go
  //     through the token-checked /api/public/journey proxy or the
  //     session-checked ones, so revoking a share link takes them away.
  //     Covers, and other objects a trip cover or place image points at,
  //     stay reachable.
  // Without PublicMediaService (a partial test wiring) the four mounts serve
  // nothing rather than the raw bytes.
  //
  // The `/uploads/photos/...` route below is DIFFERENT: photo URLs are
  // not embedded in unauthenticated UI contexts, so that endpoint IS
  // gated (a session JWT with pv whose user owns or is a member of the
  // photo's trip, or a share token scoped to that trip, which gets the
  // location-free copy). Without TripAccessService no session gets a photo.
  const serving = (category: StorageCategory, allows?: PublicServing['allows']): PublicServing => ({
    allows,
    rendition: (name) => (publicMedia ? publicMedia.renditionFor(category, name) : Promise.resolve(null)),
  });
  const servesFromJourneyMount = (name: string): Promise<boolean> => {
    if (!publicMedia || !orm) return Promise.resolve(false);
    return withRequestContext(orm, () => publicMedia.servesFromJourneyMount(name));
  };
  app.use('/uploads/avatars', storageStaticHandler(storage, 'avatars', serving('avatars')));
  app.use('/uploads/covers', storageStaticHandler(storage, 'covers', serving('covers')));
  app.use('/uploads/journey', storageStaticHandler(storage, 'journey', serving('journey', servesFromJourneyMount)));
  app.use('/uploads/places', storageStaticHandler(storage, 'places', serving('places')));

  // Photos require either a valid logged-in session (via JWT with the
  // password_version gate) of a user who may see the photo's trip OR a
  // share token that covers the SPECIFIC photo's trip. Previously any
  // session and any share token for any trip could request any photo
  // filename; the file name is no secret once a page has shown it.
  app.get('/uploads/photos/:filename', (req: Request<{ filename: string }>, res: Response, next: NextFunction) => {
    if (!orm) {
      next(new Error('applyPlatformUploads: no MikroORM available to build a request context for /uploads/photos/*'));
      return;
    }
    return withRequestContext(orm, () =>
      servePhoto(
        storage,
        req,
        res,
        orm.em.getRepository(Users),
        orm.em.getRepository(ShareTokens),
        orm.em.getRepository(Photos),
        orm.em.getRepository(UserSessions),
        publicMedia,
        tripAccess,
      ),
    ).catch(next);
  });

  // Block direct access to /uploads/files
  app.use('/uploads/files', (_req: Request, res: Response) => {
    res.status(401).send('Authentication required');
  });
}

/**
 * Production SPA serving: the built client static assets + the index.html catch-all
 * for client-side routes. This is the LEGACY (plain Express 4) form — a real
 * `app.get(catch-all)` registered as the terminal handler. The NestJS bootstrap can
 * NOT use this (its router terminates unmatched requests with a 404 before any
 * post-init route runs, and Express 5's path-to-regexp rejects a bare '*'); it serves
 * the SPA via the SpaFallbackFilter instead. Both produce the identical result:
 * unmatched GET → index.html in production, or a 404 for a missing build file.
 */
export function applyPlatformSpa(app: express.Application): void {
  applyPlatformStatic(app);
  // Case-sensitive on purpose (legacy parity).
  if (readEnv().app.nodeEnv !== 'production') return;
  // /.*/ rather than '*' so the helper is Express-4 and Express-5 safe.
  app.get(/.*/, (req: Request, res: Response) => answerUnmatchedGet(req, res));
}

// The optional .br is the Brotli copy the client build writes beside a hashed file
// (precompressed-static.ts); it is as immutable as the file it was made from.
function hasHashedStem(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot === -1 || !/^\w+$/.test(name.slice(dot + 1))) return false;
  let start = dot;
  while (start > 0 && /^[\w-]$/.test(name.charAt(start - 1))) start--;
  const delimiter = name.indexOf('-', Math.max(1, start));
  return delimiter !== -1 && dot - delimiter > 8;
}

function isHashedAsset(filePath: string): boolean {
  const segments = filePath.split(/[\\/]/);
  const name = segments.at(-1);
  if (segments.length < 3 || segments.at(-2) !== 'assets' || !name) return false;
  return hasHashedStem(name) || (name.endsWith('.br') && hasHashedStem(name.slice(0, -3)));
}

const NO_STORE = 'no-cache, no-store, must-revalidate';
// The pre-paint scripts and the asset list are warmed into WebKit's HTTP cache by
// the native offline shell, so they must stay storable. They only need to be
// revalidated, which is what keeps a shared cache from serving an old build.
const REVALIDATE = 'no-cache, must-revalidate';

/** Cache-Control for an unhashed file of the PWA shell, or undefined for any other file. */
function unhashedShellCacheControl(filePath: string): string | undefined {
  const name = filePath.slice(Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\')) + 1);
  if (/\.(?:html|webmanifest)$/i.test(name)) return NO_STORE;
  if (/^(?:sw|sw-push|registerSW)\.m?js$|^workbox-[\w-]+\.m?js$/i.test(name)) return NO_STORE;
  if (/\.m?js$|^asset-manifest\.json$/i.test(name)) return REVALIDATE;
  return undefined;
}

/**
 * Production static serving of the built client (JS/CSS/assets). Split out from
 * applyPlatformSpa because the NestJS bootstrap needs the static files served
 * BEFORE its router (so a real asset request returns the file, not the SPA
 * index.html), while the index.html catch-all is handled separately (legacy:
 * app.get catch-all; Nest: SpaFallbackFilter). No-op outside production.
 */
export function applyPlatformStatic(app: express.Application): void {
  // Case-sensitive on purpose (legacy parity).
  if (readEnv().app.nodeEnv !== 'production') return;
  app.use(precompressedStatic(path.join(PUBLIC_DIR, 'assets')));
  app.use(
    express.static(PUBLIC_DIR, {
      setHeaders: (res, filePath) => {
        if (isHashedAsset(filePath)) {
          // Vite puts a content hash in every name under assets/, so a file there
          // never changes. Without this the iOS app, which has no service worker,
          // cannot start offline: WebKit would revalidate each script and fail.
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          const shellCacheControl = unhashedShellCacheControl(filePath);
          if (!shellCacheControl) return;
          // index.html, sw.js, registerSW.js and the manifest keep a fixed name, so
          // a shared cache (Cloudflare turns a plain max-age=0 into hours) would pin
          // returning PWA users to an old build. Force revalidation on every request.
          res.setHeader('Cache-Control', shellCacheControl);
        }
      },
    }),
  );
}
