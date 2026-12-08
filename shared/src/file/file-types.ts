/**
 * The extensions an instance accepts for document uploads while its admin has
 * not saved a list of their own under Admin, Settings, Allowed File Types. The
 * server enforces it and the client shows it before the instance config has
 * loaded, so both read it from here. A list an admin saved is stored as text and
 * never rewritten from this one.
 *
 * `eml` is here because the booking import reads .eml mails and attaches the
 * mail to the booking it saves (#3349).
 */
export const DEFAULT_ALLOWED_FILE_TYPES =
  'jpg,jpeg,png,gif,webp,heic,pdf,doc,docx,xls,xlsx,txt,csv,pkpass,pkpasses,md,markdown,eml';

// Video support (#823). Gallery/media uploads accept these in addition to images,
// independent of the admin doc-types allowlist. Videos are stored as-is and
// streamed with HTTP Range.
export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'webm', 'mov'];

export function isVideoExtension(ext: string): boolean {
  return VIDEO_EXTENSIONS.includes(ext.toLowerCase().replace(/^\./, ''));
}

// Single authoritative blocklist for every file-upload surface (main
// file manager + collab attachments). When the admin setting
// `allowed_file_types` is `*`, this list is still enforced so the
// wildcard doesn't silently admit executables/scripts.
export const BLOCKED_EXTENSIONS = [
  // Server-rendered / scripted content that could XSS a viewer. Downloads are
  // served inline with an extension-derived Content-Type, so every spelling a
  // browser renders as a document has to be listed, not just the common ones.
  '.svg',
  '.svgz',
  '.html',
  '.htm',
  '.shtml',
  '.shtm',
  '.xml',
  '.xhtml',
  '.xht',
  // Scripts
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.php',
  '.py',
  '.rb',
  '.pl',
  // Executables
  '.exe',
  '.bat',
  '.sh',
  '.cmd',
  '.msi',
  '.dll',
  '.com',
  '.vbs',
  '.ps1',
  '.app',
];

/**
 * The extension of a file name with its dot, as node's posix `path.extname`
 * reads it: from the last dot of the last path segment, and empty for a name
 * that only starts with a dot (".env") or has none.
 */
function fileExtension(name: string): string {
  const base = name.slice(name.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot <= 0 || base === '..' ? '' : base.slice(dot);
}

/**
 * Whether a trip-file upload named `originalname` passes the extension rules:
 * never a blocked extension or an SVG, otherwise on the operator's list (or `*`),
 * and video regardless of that list (#823). The server's multipart filter and MCP
 * upload tool decide with it, and the client asks it before it hands a file to
 * that upload, so neither side can drift from the other.
 */
export function isUploadTypeAllowed(originalname: string, mimetype: string, allowedList: string): boolean {
  const ext = fileExtension(originalname).toLowerCase();
  if (BLOCKED_EXTENSIONS.includes(ext) || mimetype.includes('svg')) return false;
  const allowed = allowedList.split(',').map((e) => e.trim().toLowerCase());
  const fileExt = ext.replace('.', '');
  return allowed.includes(fileExt) || isVideoExtension(fileExt) || allowed.includes('*');
}
