import { TrekShell } from './trekShell';

/**
 * The app's stand-in for a service worker, so it starts without its server (a
 * trip without reception, a server at home out of reach). WKWebView runs none
 * for a domain the app does not list at build time, and Android's web view
 * none on a plain-http server, the usual address of a server at home. So the
 * native side keeps a copy of the start page (TrekShellPlugin.refreshOfflineCopy)
 * and every chunk of the current build: iOS in WebKit's HTTP cache, which this
 * fills (the server marks the files immutable), Android in the app's own store,
 * which the native side fills from the list this hands it. A cold start without
 * the server then loads the stored start page under the server's origin and
 * finds all its scripts, including the lazy routes nobody has opened yet.
 */

const MANIFEST_URL = '/asset-manifest.json';
/**
 * Few at a time and at low priority: the warm-up runs while the user already
 * moves through the app, and the page they open must never queue behind it.
 * Measured on a phone: four at normal priority held a first visit to Vacay
 * back by five to seven seconds right after a server update.
 */
const CONCURRENCY = 2;
/** The build whose files are all in the cache; a launch on the same build skips the walk. */
// Older iOS builds counted an HTTP error page as a cached asset. Warm those builds once more.
const WARMED_KEY = 'trek.offlineShellBuild.v2';
const LOCALE_KEY = /\/i18n\/([^/]+)\/index\.[cm]?js$/;

interface ManifestChunk {
  file?: string;
  css?: string[];
  assets?: string[];
}

/**
 * Every file of the build, without the translations of other languages: only
 * the user's own and English (the fallback) are needed offline, the other 25
 * would cost several megabytes per build for nothing.
 */
export function manifestFiles(manifest: unknown, language?: string): string[] {
  if (typeof manifest !== 'object' || manifest === null) return [];
  const keep = new Set(['en', language ?? 'en']);
  const files = new Set<string>();
  for (const [key, chunk] of Object.entries(manifest as Record<string, ManifestChunk>)) {
    const locale = LOCALE_KEY.exec(key)?.[1];
    if (locale && !keep.has(locale)) continue;
    if (typeof chunk?.file === 'string') files.add(chunk.file);
    for (const list of [chunk?.css, chunk?.assets]) {
      if (Array.isArray(list)) list.forEach((f) => typeof f === 'string' && files.add(f));
    }
  }
  return [...files];
}

/**
 * The classic scripts the start page loads from the server's root
 * (theme-boot.js, shell-guard.js). They block the first paint and come from
 * the public folder, which the build's manifest does not list.
 */
function pageScripts(doc: Document = document): string[] {
  const files: string[] = [];
  doc.querySelectorAll<HTMLScriptElement>('script[src]').forEach((script) => {
    if (script.type === 'module') return;
    const url = new URL(script.getAttribute('src') ?? '', doc.baseURI);
    const path = url.pathname.slice(1);
    if (url.origin === window.location.origin && path && !path.includes('/')) files.push(path);
  });
  return files;
}

/** True when every file was fetched. */
async function warmCache(files: string[], fetchFile: (path: string) => Promise<unknown>): Promise<boolean> {
  const queue = [...files];
  let complete = true;
  const worker = async (): Promise<void> => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      try {
        await fetchFile(`/${path}`);
      } catch {
        // One missing chunk must not stop the rest; the next launch tries again.
        complete = false;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return complete;
}

function warmedBuild(): string | null {
  try {
    return window.localStorage.getItem(WARMED_KEY);
  } catch {
    return null;
  }
}

function rememberWarmed(build: string): void {
  try {
    window.localStorage.setItem(WARMED_KEY, build);
  } catch {
    // Not remembered: the next launch walks the files again, from the cache.
  }
}

export async function keepOfflineShellFresh(
  fetchImpl: typeof fetch = fetch,
  language?: string,
  nativeStore = false
): Promise<boolean> {
  const startPage = nativeStore ? null : await TrekShell.refreshOfflineCopy();
  const response = await fetchImpl(MANIFEST_URL, { cache: 'no-store' });
  if (!response.ok) return false;
  const files = manifestFiles(await response.json(), language);
  if (!files.length) return false;
  // The build and the language together: a new language needs its own chunk.
  const build = `${[...files].sort((a, b) => a.localeCompare(b)).find((f) => /index-[^/]+\.js$/.test(f)) ?? files.length}:${language ?? 'en'}`;
  if (nativeStore) {
    // The native side fetches only what its store lacks, and keeps the start page fresh each time.
    const { complete } = await TrekShell.refreshOfflineCopy({ files: [...new Set([...files, ...pageScripts()])] });
    if (complete) rememberWarmed(build);
    return complete === true;
  }
  if (warmedBuild() === build) return startPage?.saved === true;
  const complete = await warmCache(files, async (path) => {
    const asset = await fetchImpl(path, { priority: 'low' } as RequestInit);
    if (!asset.ok) throw new Error(`Could not cache ${path}: HTTP ${asset.status}`);
    await asset.blob();
  });
  if (complete) rememberWarmed(build);
  return complete && startPage?.saved === true;
}
