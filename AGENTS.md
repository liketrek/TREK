# TREK travel planner

Workspace commands: [../AGENTS.md](../AGENTS.md). Use `make help` for targets and `README.md` for screenshot testing. Read `docs/lessons.md` before changes; track work in `docs/todo.md`.

## Local access and data safety

- Sandbox `EPERM`/`EACCES` on ports, Docker, databases, or browser access can be environment restrictions. Check output and service state before diagnosing an app bug or restarting services.
- Use documented targets and isolated E2E infrastructure. Never work around restrictions by changing ports, disabling auth/origin checks, or switching to a personal database.
- Docker-backed work requires the daemon/socket to be reachable. If blocked, report it and request narrowly scoped elevated access; do not substitute databases.
- API/Vite and browser tests need permission to bind/reach their configured ports. Distinguish permission errors from crashes; use approved local access instead of repeated restarts.
- Keep credentials and personal travel data out of screenshots and logs. Prefer the Playwright capture workflow and inspect its screenshots; use interactive browser tools only when available and relevant.

## Screenshot artifacts

`make capture`, `make capture-target ARGS='--grep "account tab"'`, and `npm run shots --workspace=client` force `CI=1`: Playwright uses isolated ports/database and does not reuse the personal dev server. Preserve this isolation.

Captures write uncommitted PNG, DOM HTML, and stylesheet/computed-style JSON to `client/e2e/.tmp/shots/`. Inspect these artifacts before promoting PNGs with `make capture-promote` into `wiki/assets/`; `ARGS=--dry` previews promotion. HTML/CSS remain in staging. `docs/screenshots/` is separate marketing artwork.

Targeted captures still build shared code and run the seed project. Filters match test/describe titles; screenshot cases live in `client/e2e/screenshots/`. Seed/catalog definitions are in `client/e2e/seed.ts`, `client/e2e/fixtures/atlas-wonders.json`, and `server/src/db/seeds/atlas-wonders.json`.
