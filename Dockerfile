# ── Stage 0: gosu ────────────────────────────────────────────────────────────
# Rebuild gosu with a current Go toolchain so the runtime image ships no stale
# Go stdlib (Debian's apt gosu is built with an old Go that trips CVE scanners).
# The binary and its runtime behaviour are identical to the apt package.
FROM golang:1.26-alpine AS gosu-build
# Pinned to the commit of gosu's 1.19 tag: @latest made every build pick up whatever
# was pushed last, and the tag itself is not a semver version go install accepts.
RUN CGO_ENABLED=0 GOBIN=/out go install github.com/tianon/gosu@6456aaa0f3c854d199d0f037f068eb97515b7513

# ── Stage 1: shared ──────────────────────────────────────────────────────────
FROM node:24-alpine AS shared-builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
RUN npm ci --workspace=shared
COPY shared/ ./shared/
RUN npm run build --workspace=shared

# ── Stage 2: client ──────────────────────────────────────────────────────────
FROM node:24-alpine AS client-builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY client/package.json ./client/
RUN npm ci --workspace=client
COPY --from=shared-builder /app/shared/dist ./shared/dist
COPY client/ ./client/
# A prerelease build does not bump client/package.json, so the bundle takes its
# version from the same build argument the server's VERSION file comes from.
ARG APP_VERSION=dev
RUN npm run build --workspace=client

# ── Stage 3: server ──────────────────────────────────────────────────────────
# --ignore-scripts: nothing here needs a postinstall, tsc only reads types. The one
# native module, better-sqlite3, ships its binaries inside the npm tarball since 13.x.
FROM node:24-alpine AS server-builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
RUN npm ci --workspace=server --ignore-scripts
COPY --from=shared-builder /app/shared/dist ./shared/dist
COPY server/ ./server/
# The globe Atlas geometry is built from the committed boundary files (no network,
# deterministic) here rather than committed; it lands in server/assets with the rest.
RUN node server/scripts/build-atlas-mesh.mjs
RUN npm run build --workspace=server

# ── Stage 4: runtime base ────────────────────────────────────────────────────
# The final stage's base: node:24-trixie-slim with the Debian security fixes
# and the few packages the container itself uses (dumb-init, wget for the
# health check, tzdata, CA certificates). Stage 5 builds on top of it, so it
# knows exactly which libraries the final image already carries.
# The upgrade takes the Debian security fixes the base image was built before
# (zlib, 11/2026, failed the image scan until node:24-trixie-slim caught up).
FROM node:24-trixie-slim AS runtime-base
RUN apt-get update && \
    apt-get upgrade -y --no-install-recommends && \
    apt-get install -y --no-install-recommends tzdata dumb-init wget ca-certificates && \
    rm -rf /var/lib/apt/lists/*

# ── Stage 5: runtime files ───────────────────────────────────────────────────
# Installs node_modules, kitinerary and the PostgreSQL client tools here and
# hands the final stage only what they need at runtime.
FROM runtime-base AS runtime-files
WORKDIR /app

# Workspace manifests only — source never enters this stage.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/

# No compiler in this stage. better-sqlite3 13.x carries prebuilt binaries for
# amd64 and arm64 inside its tarball, so there is nothing left to build: the old
# python3 + build-essential fallback compiled it against whatever Node headers
# the base image had that day, and 24.19+ headers give an addon that aborts with
# "Assertion failed: (env) != nullptr" the first time a statement is collected
# (#2421). --ignore-scripts because a lockfile-driven npm ci still synthesises
# `node-gyp rebuild` for the binding.gyp it finds, blind to the package's
# gypfile:false (npm/cli#9837). The only other install scripts among the runtime
# deps are esbuild's binary check, redundant next to its optional platform
# package, and a telemetry ping.
#
# postgresql-client-19 brings pg_dump, pg_restore and psql to
# /usr/lib/postgresql/19/bin, which back up and restore an install on Postgres
# (TREK_DB_URL). A client handles every server up to its own major and refuses
# a newer one, so the image carries the newest major TREK supports (14 to 19).
# Debian 13 ships 17 only, so it comes from the PostgreSQL project's apt
# repository (PGDG): its `main` component carries every major the project
# supports, and the package name pins the one installed. The per-major
# components can trail a new release, so the image does not rely on them. The
# repository's signing key (fingerprint B97B 0AFC AA1A 47F0 44F2 44A0 7FCC 7D46
# ACCC 4CF8) is kept beside the entrypoint instead of fetched at build time.
# Raise the package together with SUPPORTED_SERVER_MAJORS in
# server/src/db/engine/postgres/server-checks.ts.
# Earlier images carried the version 18 tools, and installs that set
# TREK_DB_PG_BIN_DIR=/usr/lib/postgresql/18/bin (the old .env.example value)
# would lose backups and the pre-migrate snapshot after updating, so that path
# stays as a link to the 19 tools, which handle every supported server.
# pg_dump, pg_restore and psql are linked into /usr/bin as well, where Debian's
# postgresql-client-common put them in earlier images, so `docker exec trek
# psql ...` keeps working. TREK itself runs them by their absolute path.
#
# kitinerary and the PostgreSQL tools are not copied as packages but as what
# they link: server/scripts/collect-runtime-files.sh lays each binary, the
# shared libraries ldd resolves for it and the data trees it reads into
# /rootfs, leaving out whatever stage 4 already has. Installed as packages,
# kitinerary's Qt pulled in Mesa, LLVM, X11, Wayland and PAM for drawing,
# about 700 MB that the headless extractor never loads. Qt runs on the
# offscreen platform (QT_QPA_PLATFORM below), so of its plugins only that
# platform, the image formats and TLS come along. The final stage runs every
# copied binary once, so a library the collector missed fails the build.
# libsqlite3-0 is no longer installed: better-sqlite3 carries its own SQLite.
COPY server/scripts/pgdg-apt-key.asc /etc/apt/keyrings/pgdg.asc
COPY server/scripts/collect-runtime-files.sh /usr/local/bin/collect-runtime-files
RUN dpkg-query -W -f '${Package} ${Version}\n' > /base-packages && \
    echo 'deb [signed-by=/etc/apt/keyrings/pgdg.asc] http://apt.postgresql.org/pub/repos/apt trixie-pgdg main' \
      > /etc/apt/sources.list.d/pgdg.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends libkitinerary-bin postgresql-client-19 && \
    extractor="$(find /usr/lib -name kitinerary-extractor -type f | head -1)" && \
    qt="$(dirname "$(dirname "$(find /usr/lib -path '*/qt6/plugins/platforms/libqoffscreen.so')")")" && \
    sh /usr/local/bin/collect-runtime-files /rootfs /base-packages \
      "$extractor" \
      /usr/lib/postgresql/19/bin/pg_dump /usr/lib/postgresql/19/bin/pg_restore /usr/lib/postgresql/19/bin/psql \
      "$qt/platforms/libqoffscreen.so" "$qt"/imageformats/*.so "$qt"/tls/*.so \
      /usr/share/mime /usr/share/iso-codes && \
    mkdir -p /rootfs/usr/bin /rootfs/usr/local/bin /rootfs/usr/lib/postgresql/18 && \
    for tool in pg_dump pg_restore psql; do ln -s /usr/lib/postgresql/19/bin/$tool /rootfs/usr/bin/$tool; done && \
    ln -s "$extractor" /rootfs/usr/local/bin/kitinerary-extractor && \
    ln -s /usr/lib/postgresql/19/bin /rootfs/usr/lib/postgresql/18/bin && \
    npm ci --workspace=server --omit=dev --ignore-scripts && \
    rm -rf /var/lib/apt/lists/*

# ── Stage 6: production runtime ──────────────────────────────────────────────
FROM runtime-base
WORKDIR /app

COPY --from=runtime-files /rootfs/ /
# Everything copied into /app carries --chown=node:node: a recursive chown in a
# later layer would copy up every inode it touches and duplicate the whole tree
# in the image.
COPY --chown=node:node --from=runtime-files /app ./

# gosu rebuilt with a current Go toolchain (stage 0). The entrypoint drops to node
# with setpriv since #3135; gosu stays in the image for anyone who calls it by hand.
COPY --from=gosu-build /out/gosu /usr/local/bin/gosu

ENV XDG_CACHE_HOME=/tmp/kf6-cache
# Prevent Qt from probing for a display in headless containers.
ENV QT_QPA_PLATFORM=offscreen
# A UTF-8 locale, so Qt does not warn about the C locale on every extractor run.
ENV LANG=C.UTF-8
# Fixed path for both amd64 (static binary) and arm64 (symlink to apt binary).
# Override with KITINERARY_EXTRACTOR_PATH if you install it elsewhere.
ENV KITINERARY_EXTRACTOR_PATH=/usr/local/bin/kitinerary-extractor

COPY --chown=node:node --from=server-builder /app/server/dist ./server/dist
# Runtime data assets read from server/assets at runtime: airports.json (flight
# transport search), atlas/*.geojson.gz + atlas/admin1/*.geojson.gz (Atlas
# country/region map) and postgres/baseline.* (the schema a fresh Postgres
# database starts from). The build
# only emits dist, so these must be copied explicitly or the features silently
# degrade to empty in the image.
COPY --chown=node:node --from=server-builder /app/server/assets ./server/assets
# The in-app help pages (/help) read this straight from disk at runtime, so the
# docs always match the version running. Without it, wikiService falls back to
# fetching the GitHub wiki, which tracks main and needs network access.
COPY --chown=node:node wiki ./wiki
# tsconfig-paths/register reads this at runtime to resolve MCP SDK paths.
COPY --chown=node:node server/tsconfig.json ./server/
# Encryption-key rotation is run on demand via tsx (a prod dep) straight from the
# raw .ts source (the command and its stores module). They never enter dist, so they must be copied in explicitly or
# `node --import tsx scripts/migrate-encryption.ts` fails with module-not-found.
COPY --chown=node:node server/scripts/migrate-encryption.ts server/scripts/migrate-encryption-stores.ts ./server/scripts/
# Admin recovery script (node server/reset-admin.js) for locked-out installs.
COPY --chown=node:node server/reset-admin.js ./server/reset-admin.js
COPY --chown=node:node --from=shared-builder /app/shared/dist ./shared/dist
COPY --chown=node:node --from=client-builder /app/client/dist ./server/public
COPY --chown=node:node --from=client-builder /app/client/public/fonts ./server/public/fonts

# journey/ and places/ must be listed here and in server/src/index.ts (#1762) —
# a dir created lazily on first upload needs write permission on the uploads
# mount point itself, which fails with EACCES when the bind-mounted host dir
# isn't writable by node. Only paths this layer creates are chowned; anything
# already in the image arrived node-owned via --chown above.
#
# The same layer runs every binary stage 5 collected, and loads better-sqlite3,
# so a shared library left behind fails the build instead of a backup or a
# booking import at runtime. npm is only needed to install, so it goes.
RUN mkdir -p /app/data/logs /app/uploads/files /app/uploads/covers /app/uploads/avatars \
      /app/uploads/photos /app/uploads/journey /app/uploads/places && \
    ln -s /app/uploads /app/server/uploads && \
    ln -s /app/data /app/server/data && \
    chown node:node /app && \
    chown -R node:node /app/data /app/uploads && \
    chown -h node:node /app/server/uploads /app/server/data && \
    "$KITINERARY_EXTRACTOR_PATH" --version && \
    for tool in pg_dump pg_restore psql; do /usr/lib/postgresql/18/bin/$tool --version; done && \
    (cd /app/server && node -e "require('better-sqlite3')(':memory:').prepare('select 1').get()") && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
ENV NODE_USE_ENV_PROXY=1
ENV PORT=3000
# The version goes into a file, not into ENV. A container keeps its environment
# when it is recreated on a newer image (Portainer's recreate, a copied run
# config), so an APP_VERSION env var would keep announcing the old release and
# the clients would never pick up the new bundle. The server reads this file
# first (server/src/app-config/image-version.ts).
ARG APP_VERSION=dev
RUN if [ "$APP_VERSION" != "dev" ]; then printf '%s\n' "$APP_VERSION" > /app/server/VERSION; fi

# OCI metadata: Renovate, Watchtower and the registries read the source label to
# link an image update to its release notes (#1498). The release workflows add
# the commit and the build time; a local build carries everything else.
LABEL org.opencontainers.image.title="TREK" \
      org.opencontainers.image.description="Self-hosted collaborative travel planner" \
      org.opencontainers.image.url="https://github.com/liketrek/TREK" \
      org.opencontainers.image.source="https://github.com/liketrek/TREK" \
      org.opencontainers.image.documentation="https://github.com/liketrek/TREK/wiki" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${APP_VERSION}"

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://localhost:${PORT:-3000}/api/health" || exit 1

# Start-up lives in a script, not an inline `sh -c` string: container management
# UIs re-tokenise Config.Cmd when you edit a container in place, and a command
# carrying quotes does not survive that round-trip (the container then dies with
# a shell syntax error before Node starts). A CMD of one bare token does.
COPY server/scripts/entrypoint.sh /usr/local/bin/trek-entrypoint
# Root-owned on purpose: it runs as root and drops to node itself, with setpriv.
# chmod is explicit because a checkout on Windows carries no exec bit.
RUN chmod 0755 /usr/local/bin/trek-entrypoint

ENTRYPOINT ["dumb-init", "--"]
CMD ["/usr/local/bin/trek-entrypoint"]
