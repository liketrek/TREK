import fs from 'node:fs';
import path from 'node:path';

/**
 * A restore unpacks into owner-only staging. Uploads and plugin files leave
 * it with the modes they had before staging was tightened (the defaults under
 * the usual 022 umask), so a restore does not change who may read them. The
 * database and the encryption key keep their owner-only copies.
 */
const RESTORED_FILE_MODE = 0o644;
const RESTORED_DIR_MODE = 0o755;

/** Best effort: a filesystem without modes keeps what it has. False when the chmod was refused. */
function giveRestoredMode(target: string, mode: number): boolean {
  try {
    fs.chmodSync(target, mode);
    return true;
  } catch {
    return false;
  }
}

/**
 * Give `root` and every folder and file under it the restored default mode.
 * Links are left alone. Calls `warn` once, with a count, for the entries a
 * filesystem without modes refused.
 */
export function giveRestoredModes(root: string, warn: (message: string) => void): void {
  let refused = 0;
  const walk = (dir: string): void => {
    if (!giveRestoredMode(dir, RESTORED_DIR_MODE)) refused++;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      refused++;
      return;
    }
    for (const entry of entries) {
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.isFile() && !giveRestoredMode(target, RESTORED_FILE_MODE)) refused++;
    }
  };
  walk(root);
  if (refused > 0) {
    warn(`[restore] ${refused} of the restored entries under ${root} keep their staging mode`);
  }
}
