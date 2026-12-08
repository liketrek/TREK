import { readEnv } from '../../app-config';
import { resolveDataPaths } from '../../app-config/data-paths';
import { DEFAULT_ALLOWED_FILE_TYPES } from '@trek/shared';

import path from 'path';

/**
 * File-domain constants and pure helpers, split out of FilesService because
 * they are consumed at module-load time (multer interceptor configs in the
 * files/collab/journey controllers and the plugin host factory) where no DI
 * container exists yet. Everything here is DB-free and side-effect-free at
 * import; the one request-time DB read those configs need lives in
 * files.bridge.ts.
 */

// FILE_UPLOAD_LIMIT_MB, 50 MB by default (#1364). Read once at load, like the
// backup cap: the multer configs that use it are built before the container.
export const MAX_FILE_SIZE = readEnv().files.uploadLimitMb * 1024 * 1024;
// The list in force while no admin saved one; shared so the client shows the same.
export const DEFAULT_ALLOWED_EXTENSIONS = DEFAULT_ALLOWED_FILE_TYPES;

// The video list, the blocklist and the extension rule live in @trek/shared so the
// client can ask the same question before it hands a file to the trip upload.
export { BLOCKED_EXTENSIONS, VIDEO_EXTENSIONS, isUploadTypeAllowed, isVideoExtension } from '@trek/shared';

// Videos are larger than other uploads: phone clips need a higher cap.
export const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500 MB

export function isVideoMime(mime: string | undefined | null): boolean {
  return !!mime && mime.startsWith('video/');
}

/** `<server>/uploads/files`, from the one data layout. */
export const filesDir = path.join(resolveDataPaths().uploadsDir, 'files');
