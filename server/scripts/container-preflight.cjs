'use strict';
// Loaded with `node --require` ahead of the server in the Docker image, which has
// no shell for an entrypoint script. It lives outside /app on purpose: the one
// mistake it catches is a volume mounted over /app, which would hide it too.
//
// It stops the start with a message that says what to do, instead of the
// errors Node would give a moment later: "Cannot find module
// 'tsconfig-paths/register'" for a volume over /app, EACCES for a data or
// uploads directory the container's user cannot write. The image runs as uid
// 1000 and holds no privilege to correct ownership itself.
const fs = require('node:fs');

function fail(lines) {
  for (const line of lines) console.error(line);
  process.exit(1);
}

if (!fs.existsSync('/app/server/dist/index.js') || !fs.existsSync('/app/node_modules/tsconfig-paths')) {
  fail([
    'FATAL: TREK application files are missing from the image.',
    'A volume is likely mounted over /app, which hides the app code.',
    'Mount ONLY your data and uploads dirs: -v ./data:/app/data -v ./uploads:/app/uploads',
    'Do NOT mount a volume at /app. See https://github.com/liketrek/TREK/wiki/Troubleshooting',
  ]);
}

const uid = typeof process.getuid === 'function' ? process.getuid() : null;
const gid = typeof process.getgid === 'function' ? process.getgid() : null;
for (const dir of ['/app/data', '/app/uploads']) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
  } catch {
    fail([
      `FATAL: ${dir} is not writable by the user TREK runs as (uid ${uid}, gid ${gid}).`,
      'The container does not run as root and cannot change ownership itself.',
      'Give the mounted directories to that user once, on the host:',
      '  sudo chown -R 1000:1000 ./data ./uploads',
      'See https://github.com/liketrek/TREK/wiki/Troubleshooting',
    ]);
  }
}
