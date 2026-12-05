import { readEnv } from '../../app-config';
import { resolveDataPaths } from '../../app-config/data-paths';

import fs from 'node:fs';
import path from 'node:path';

/**
 * Filesystem layout for the plugin system (#plugins). Code and data are two
 * separate trees so the child can be given a read-only view of its code and a
 * read-write view of only its own data (M1 sets the env; the container runtime
 * in v2 enforces the mounts).
 *
 * Defaults sit under the persisted data dir (server/data), overridable by env
 * so a Docker deployment can point them at dedicated volumes.
 */

const DATA_ROOT = resolveDataPaths().dataDir;

// Read lazily so a deployment (or a test) can point these at dedicated volumes
// via env without import-order surprises.
export function pluginsCodeRoot(): string {
  return readEnv().plugins.dir || path.join(DATA_ROOT, 'plugins');
}
export function pluginsDataRoot(): string {
  return readEnv().plugins.dataDir || path.join(DATA_ROOT, 'plugins-data');
}

/**
 * Plugin ids reach these helpers straight from a route parameter — `POST
 * /api/admin/plugins/:id/uninstall` hands its id to pluginCodeDir, and what comes
 * back goes to a recursive remove. Express decodes `%2F` AFTER routing, so
 * `..%2F..%2Fuploads` still matches the route and arrives here as
 * `../../uploads`; a plain path.join then points outside the plugin tree.
 *
 * Deliberately narrower than the manifest's ID_RE, which demands 3–40 lowercase
 * characters and is the right rule at install time. This one only has to keep an
 * id from leaving its parent, so it stays permissive about length and case and
 * refuses exactly what steers a path: separators, a leading dot, and the
 * drive/stream colon.
 */
const SAFE_PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function safePluginId(id: string): string {
  if (typeof id !== 'string' || id.length > 64 || !SAFE_PLUGIN_ID.test(id)) {
    throw new Error(`invalid plugin id: ${JSON.stringify(id)}`);
  }
  return id;
}

/** A plugin's installed code directory (contains trek-plugin.json + server/index.js). */
export function pluginCodeDir(id: string): string {
  return path.join(pluginsCodeRoot(), safePluginId(id));
}

/**
 * The plugin code dir with symlinks resolved. The data root is often a symlink
 * (Docker mounts `server/data` -> a volume), and the OS permission model checks
 * REAL paths — forking the child from the real path keeps path resolution from
 * ever touching the symlinked parent (which would need a broad read grant).
 * Falls back to the lexical path if the dir does not exist yet.
 */
export function pluginRealCodeDir(id: string): string {
  try {
    return fs.realpathSync(pluginCodeDir(id));
  } catch {
    return pluginCodeDir(id);
  }
}

/**
 * Give a plugin its own `package.json` (only if it ships none) so Node resolves
 * the child's module type AT the plugin root and never walks up into the data
 * dir — which, under the permission model, is denied (that's the whole point).
 * Defaults to CommonJS, matching the plain `module.exports` plugins ship.
 */
export function ensurePluginModuleType(codeDir: string): void {
  try {
    const pkg = path.join(codeDir, 'package.json');
    if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, '{"type":"commonjs"}\n');
  } catch {
    /* best effort — a missing package.json only matters under --permission */
  }
}

/** A plugin's writable data directory (its own sqlite file + any blobs). */
export function pluginDataDir(id: string): string {
  return path.join(pluginsDataRoot(), safePluginId(id));
}

/** The plugin's own sqlite file — opened by the HOST, reached by the plugin only via RPC. */
export function pluginDbFile(id: string): string {
  return path.join(pluginDataDir(id), 'plugin.db');
}

/**
 * The child bootstrap entry + the execArgv to fork it with.
 *
 * Prod/dev run the tsc output, so the sibling `runtime/plugin-host-entry.js`
 * exists and forks as plain node. Under vitest the code runs from `src` as TS,
 * so no `.js` sibling exists — fall back to the `.ts` source loaded via tsx (a
 * prod dependency). This keeps the fork path identical in tests and production.
 */
export function resolveChildEntry(): { entry: string; execArgv: string[]; forkCwd?: string; jsMode: boolean } {
  const js = path.join(__dirname, 'runtime', 'plugin-host-entry.js');
  const ts = path.join(__dirname, 'runtime', 'plugin-host-entry.ts');
  if (!fs.existsSync(js) && fs.existsSync(ts)) {
    // tsx (dev/test only) is resolved relative to the child's cwd, so the child
    // must run from a dir where `tsx` is on the node_modules chain (the server
    // root) — NOT the plugin dir. The plugin itself is still loaded by absolute
    // path via createRequire, so this doesn't weaken the prod isolation, where
    // the .js branch below keeps cwd at the plugin dir. tsx compiles TS on the
    // fly and walks node_modules, so the OS-level permission model can't be
    // applied here — it is a prod-only hardening (jsMode).
    return { entry: ts, execArgv: ['--import', 'tsx'], forkCwd: process.cwd(), jsMode: false };
  }
  return { entry: js, execArgv: ['--max-old-space-size=192'], jsMode: true };
}

/**
 * The compiled server code root (…/dist), computed from this module's location.
 * The plugin child needs read access to it to load its bootstrap + SDK; it must
 * NOT be granted the data root (trek.db, .jwt_secret, .encryption_key live there).
 */
export function serverCodeRoot(): string {
  // __dirname = …/dist/nest/plugins  →  …/dist
  return path.resolve(__dirname, '../..');
}

/**
 * The network grant for a plugin child, on the Node versions that need one.
 *
 * Up to Node 24 `--permission` leaves the network alone. From Node 25 it covers the
 * network too, and a child started without `--allow-net` gets ERR_ACCESS_DENIED on
 * every lookup and connect, so no plugin can reach even a host it was granted (#3045).
 * Node 24 exits with "bad option" when given the flag, so it is passed only where
 * this Node knows it.
 *
 * This restores what Node 24 does and widens nothing: which hosts a plugin may reach
 * is decided by the egress guard inside the child, from its granted `egress[]`.
 */
export function pluginNetPermissionArgs(
  knownFlags: { has(flag: string): boolean } = process.allowedNodeEnvironmentFlags,
): string[] {
  return knownFlags.has('--allow-net') ? ['--allow-net'] : [];
}

/**
 * Node OS-level permission-model flags for a plugin child (#plugins, #2 security
 * hardening). `--permission` denies filesystem write, child_process, worker
 * threads and native addons outright; `--allow-fs-read` is scoped to exactly the
 * code the child must load (the compiled server dir + this plugin's own code
 * dir). Result: the child can no longer read trek.db / the secret files or shell
 * out, closing the direct-filesystem and RCE escapes that bypass the RPC layer.
 * Empty (opt-out) when TREK_PLUGIN_PERMISSIONS=off.
 */
let warnedPermissionsOff = false;
export function pluginPermissionArgs(pluginId: string): string[] {
  if (readEnv().plugins.permissionsOff) {
    // Refuse outright when somebody other than this install's admin runs it. A
    // warning is the right answer for a machine its owner chose to trust; here
    // the person who set the flag and the people whose data is in the database
    // are not the same person, and "fail closed" is the repo rule for exactly
    // that case. Nothing spawns rather than spawning without the jail.
    if (readEnv().managed.enabled) {
      throw new Error(
        'TREK_PLUGIN_PERMISSIONS=off is refused on a centrally administered install: ' +
          'the OS permission jail is what keeps an installed plugin out of trek.db and the secret files.',
      );
    }
    // The OS permission jail is the boundary that stops an installed plugin from
    // reading trek.db / the secret files / shelling out. Turning it off makes plugin
    // isolation crash-only — surface that loudly once so an operator can't leave it
    // off by accident.
    if (!warnedPermissionsOff) {
      warnedPermissionsOff = true;
      console.warn(
        '[plugins] TREK_PLUGIN_PERMISSIONS=off — the OS permission jail is DISABLED; installed plugins run with full Node access to this process. Only use this on a machine you fully trust.',
      );
    }
    return [];
  }
  const codeRoot = serverCodeRoot();
  return [
    '--permission',
    // Built-in SQLite is outside Node's filesystem allowlist. Plugins use ctx.db.
    '--no-experimental-sqlite',
    `--allow-fs-read=${codeRoot}`,
    // The server package.json sits one level above dist and Node reads it to
    // resolve the child's module type. Grant just that file — never its dir,
    // which also holds the `data` symlink to trek.db and the secret files.
    `--allow-fs-read=${path.join(codeRoot, '..', 'package.json')}`,
    // The plugin's own code, by REAL path (see pluginRealCodeDir).
    `--allow-fs-read=${pluginRealCodeDir(pluginId)}`,
    ...pluginNetPermissionArgs(),
  ];
}
