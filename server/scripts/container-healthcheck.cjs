'use strict';
// HEALTHCHECK of the Docker image, which has no shell and no wget. Asks the
// liveness endpoint on the port the server listens on (PORT, as the server
// reads it) and exits 0 on a 2xx answer, 1 on anything else.
const http = require('node:http');

const port = process.env.PORT || '3000';
const req = http.get({ host: 'localhost', port, path: '/api/health', timeout: 4000 }, (res) => {
  res.resume();
  process.exit(res.statusCode >= 200 && res.statusCode < 300 ? 0 : 1);
});
req.on('timeout', () => req.destroy(new Error('timed out')));
req.on('error', () => process.exit(1));
