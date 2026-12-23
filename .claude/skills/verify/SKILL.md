---
name: verify
description: End-to-end verification for world-travel (TREK) changes, including UI screenshots with the isolated E2E stack.
---

# Verify world-travel

Run from the repo root.

1. **Unit/logic:** `make test`.
2. **Static gate:** `make check` (lint + format + build + test; `theme:lint` must pass, so use existing theme tokens).
3. **UI changes:** `make capture` (or `make capture-target ARGS='--grep "<name>"'` for one flow). It forces `CI=1`: isolated ports and database. **Never** run it against, or substitute, the personal `make start` dev server/database.
4. Screenshots land in `client/e2e/.tmp/shots/` (PNG, DOM HTML, computed styles, uncommitted). Inspect the images directly. Only run `make capture-promote` into `wiki/assets/` when asked.
5. Keep credentials and personal travel data out of screenshots and logs.
6. Sandbox `EPERM`/`EACCES` on ports, Docker, or browsers is an environment restriction, not an app bug: report it and stop rather than changing ports or disabling auth/origin checks.

Report concrete evidence and anything not run.
