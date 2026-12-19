# The image runs TREK as uid 1000 on a distroless base: no shell, no package
# manager, no setuid binaries, nothing started as root. It needs no capability
# at all and runs on a read-only root filesystem, with /tmp as the only
# scratch space and /app/data and /app/uploads as the only places it writes.
# Those two must be writable by uid 1000; the container holds no privilege to
# change their ownership (wiki: Install-Docker-Compose, Troubleshooting).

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


# ── Stage 4: runtime files ───────────────────────────────────────────────────
# The final image is Google's distroless Node 24 on Debian 13. It has no apt,
# so everything it needs beyond Node is installed here, on the Debian 13 image
# of the same Node major, and laid into /rootfs, which the final stage copies
# over its base. Keep the two on the same Debian release: the binaries copied
# from here link against the libraries the base ships.
# Dependabot moves the digest; the tag names the Debian release and Node major.
FROM gcr.io/distroless/nodejs24-debian13:latest@sha256:51e7a46572a894c9c7be64145d557fc3f9ae167d52b86aa9dcf8daea99d06e55 AS distroless

FROM node:24-trixie-slim AS runtime-files
WORKDIR /app

# Workspace manifests only — source never enters the runtime.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/

# What the base already ships, so the collector leaves it out, and the base's
# users, which the node user is added to.
COPY --from=distroless /var/lib/dpkg/status.d /distroless/status.d
COPY --from=distroless /etc/passwd /etc/group /distroless/etc/
COPY server/scripts/collect-runtime-files.sh /usr/local/bin/collect-runtime-files

# What the image runs besides Node, collected into /rootfs with the libraries
# each one links against (server/scripts/collect-runtime-files.sh):
# - kitinerary-extractor (libkitinerary-bin), which reads booking documents,
#   with the Qt plugins it loads at runtime (the offscreen platform, the image
#   formats, TLS) and the data it reads (the MIME database, ISO codes).
# - pg_dump, pg_restore and psql from postgresql-client-19, in
#   /usr/lib/postgresql/19/bin, which back up and restore an install on
#   Postgres (TREK_DB_URL). A client handles every server up to its own major
#   and refuses a newer one, so the image carries the newest major TREK
#   supports (14 to 19). Debian 13 ships 17 only, so it comes from the
#   PostgreSQL project's apt repository (PGDG): its `main` component carries
#   every major the project supports, and the package name pins the one
#   installed. The repository's signing key (fingerprint B97B 0AFC AA1A 47F0
#   44F2 44A0 7FCC 7D46 ACCC 4CF8) is kept in the repository instead of fetched
#   at build time. Raise the package together with SUPPORTED_SERVER_MAJORS in
#   server/src/db/engine/postgres/server-checks.ts.
# - dumb-init: PID 1, passes the stop signal on to Node and reaps children.
# The upgrade takes the Debian security fixes the base image was built before.
#
# Earlier images carried the version 18 tools, and installs that set
# TREK_DB_PG_BIN_DIR=/usr/lib/postgresql/18/bin (the old .env.example value)
# would lose backups and the pre-migrate snapshot after updating, so that path
# stays as a link to the 19 tools, which handle every supported server.
#
# The node user keeps uid and gid 1000, which every existing volume already
# belongs to; the distroless base's own nonroot user is 65532.
#
# No compiler. better-sqlite3 13.x carries prebuilt binaries for amd64 and
# arm64 inside its tarball, so there is nothing left to build: compiling it
# against whatever Node headers the image had that day gave an addon that
# aborts with "Assertion failed: (env) != nullptr" (#2421). --ignore-scripts
# because a lockfile-driven npm ci still synthesises `node-gyp rebuild` for the
# binding.gyp it finds, blind to the package's gypfile:false (npm/cli#9837).
# The only other install scripts among the runtime deps are esbuild's binary
# check, redundant next to its optional platform package, and a telemetry ping.
COPY server/scripts/pgdg-apt-key.asc /etc/apt/keyrings/pgdg.asc
RUN echo 'deb [signed-by=/etc/apt/keyrings/pgdg.asc] http://apt.postgresql.org/pub/repos/apt trixie-pgdg main' \
      > /etc/apt/sources.list.d/pgdg.list && \
    apt-get update && \
    apt-get upgrade -y --no-install-recommends && \
    apt-get install -y --no-install-recommends dumb-init libkitinerary-bin postgresql-client-19 && \
    extractor="$(find /usr/lib -name kitinerary-extractor -type f)" && \
    qt="$(dirname "$(dirname "$(find /usr/lib -path '*/qt6/plugins/platforms/libqoffscreen.so')")")" && \
    sh /usr/local/bin/collect-runtime-files /rootfs /distroless/status.d \
      /usr/bin/dumb-init "$extractor" \
      /usr/lib/postgresql/19/bin/pg_dump /usr/lib/postgresql/19/bin/pg_restore /usr/lib/postgresql/19/bin/psql \
      "$qt/platforms/libqoffscreen.so" "$qt"/imageformats/*.so "$qt"/tls/*.so \
      /usr/share/mime /usr/share/iso-codes /usr/lib/locale/C.utf8 && \
    mkdir -p /rootfs/etc /rootfs/usr/local/bin /rootfs/usr/lib/postgresql/18 && \
    ln -s "$extractor" /rootfs/usr/local/bin/kitinerary-extractor && \
    ln -s /usr/lib/postgresql/19/bin /rootfs/usr/lib/postgresql/18/bin && \
    ln -s /nodejs/bin/node /rootfs/usr/local/bin/node && \
    { cat /distroless/etc/passwd; echo 'node:x:1000:1000:node:/home/node:/sbin/nologin'; } > /rootfs/etc/passwd && \
    { cat /distroless/etc/group; echo 'node:x:1000:'; } > /rootfs/etc/group && \
    npm ci --workspace=server --omit=dev --ignore-scripts && \
    rm -rf /var/lib/apt/lists/*

# The only directories uid 1000 owns. journey/ and places/ must be listed here
# and in server/src/index.ts (#1762): a dir created lazily on first upload
# needs write permission on the uploads mount point itself. A named volume
# takes this ownership from the image on first use; a bind mount keeps the
# host's. The links keep the paths older configurations name working.
RUN mkdir -p /owned/data/logs /owned/uploads/files /owned/uploads/covers /owned/uploads/avatars \
      /owned/uploads/photos /owned/uploads/journey /owned/uploads/places /owned/home && \
    ln -s /app/uploads /app/server/uploads && \
    ln -s /app/data /app/server/data

# The version goes into a file, not into ENV. A container keeps its environment
# when it is recreated on a newer image (Portainer's recreate, a copied run
# config), so an APP_VERSION env var would keep announcing the old release and
# the clients would never pick up the new bundle. The server reads this file
# first (server/src/app-config/image-version.ts).
ARG APP_VERSION=dev
RUN mkdir -p /version && \
    if [ "$APP_VERSION" != "dev" ]; then printf '%s\n' "$APP_VERSION" > /version/VERSION; fi

# ── Stage 5: production runtime ──────────────────────────────────────────────
FROM distroless

COPY --from=runtime-files /rootfs/ /

ENV XDG_CACHE_HOME=/tmp/kf6-cache
# Prevent Qt from probing for a display in headless containers.
ENV QT_QPA_PLATFORM=offscreen
# A UTF-8 locale, so Qt does not warn about the C locale on every extractor run.
ENV LANG=C.UTF-8
# Override with KITINERARY_EXTRACTOR_PATH if you install it elsewhere.
ENV KITINERARY_EXTRACTOR_PATH=/usr/local/bin/kitinerary-extractor

# Every binary copied in has to load on this base: a library the collector
# missed fails the build here rather than the feature at runtime. Exec form,
# as there is no shell.
RUN ["/usr/bin/dumb-init", "--version"]
RUN ["/usr/local/bin/kitinerary-extractor", "--version"]
RUN ["/usr/lib/postgresql/19/bin/pg_dump", "--version"]
RUN ["/usr/lib/postgresql/19/bin/pg_restore", "--version"]
RUN ["/usr/lib/postgresql/19/bin/psql", "--version"]

# Everything below is root-owned and read-only to the user TREK runs as; only
# the data and uploads directories and the home directory are its own.
WORKDIR /app
COPY --from=runtime-files /app ./
COPY --chown=1000:1000 --from=runtime-files /owned/data ./data
COPY --chown=1000:1000 --from=runtime-files /owned/uploads ./uploads
COPY --chown=1000:1000 --from=runtime-files /owned/home /home/node
COPY --from=runtime-files /version/ ./server/

COPY --from=server-builder /app/server/dist ./server/dist
# Runtime data assets read from server/assets at runtime: airports.json (flight
# transport search), atlas/*.geojson.gz + atlas/admin1/*.geojson.gz (Atlas
# country/region map) and postgres/baseline.* (the schema a fresh Postgres
# database starts from). The build only emits dist, so these must be copied
# explicitly or the features silently degrade to empty in the image.
COPY --from=server-builder /app/server/assets ./server/assets
# The in-app help pages (/help) read this straight from disk at runtime, so the
# docs always match the version running. Without it, wikiService falls back to
# fetching the GitHub wiki, which tracks main and needs network access.
COPY wiki ./wiki
# tsconfig-paths/register reads this at runtime to resolve MCP SDK paths.
COPY server/tsconfig.json ./server/
# Encryption-key rotation is run on demand via tsx (a prod dep) straight from the
# raw .ts source (the command and its stores module). They never enter dist, so they must be copied in explicitly or
# `node --import tsx scripts/migrate-encryption.ts` fails with module-not-found.
COPY server/scripts/migrate-encryption.ts server/scripts/migrate-encryption-stores.ts ./server/scripts/
# Admin recovery script (node server/reset-admin.js) for locked-out installs.
COPY server/reset-admin.js ./server/reset-admin.js
COPY --from=shared-builder /app/shared/dist ./shared/dist
COPY --from=client-builder /app/client/dist ./server/public
COPY --from=client-builder /app/client/public/fonts ./server/public/fonts
# The start-up check and the health check, outside /app: the start-up check
# reports a volume mounted over /app, which would hide anything inside it.
COPY server/scripts/container-preflight.cjs server/scripts/container-healthcheck.cjs /usr/local/lib/trek/

# The native addon has to load on this base too.
WORKDIR /app/server
RUN ["node", "-e", "require('better-sqlite3')(':memory:').prepare('select 1').get()"]

ENV NODE_ENV=production
ENV NODE_USE_ENV_PROXY=1
ENV PORT=3000

# OCI metadata: Renovate, Watchtower and the registries read the source label to
# link an image update to its release notes (#1498). The release workflows add
# the commit and the build time; a local build carries everything else.
ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="TREK" \
      org.opencontainers.image.description="Self-hosted collaborative travel planner" \
      org.opencontainers.image.url="https://github.com/liketrek/TREK" \
      org.opencontainers.image.source="https://github.com/liketrek/TREK" \
      org.opencontainers.image.documentation="https://github.com/liketrek/TREK/wiki" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${APP_VERSION}"

# Numeric, so Kubernetes' runAsNonRoot can verify it without reading passwd.
USER 1000:1000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "/usr/local/lib/trek/container-healthcheck.cjs"]

# dumb-init runs as PID 1 under the same uid as Node, so passing the stop
# signal on needs no capability. Every ENTRYPOINT and CMD element is a single
# bare token: container management UIs re-tokenise Config.Cmd when you edit a
# container in place, and an element carrying quotes or spaces does not survive
# that round-trip (#2374). cwd is /app/server, so tsconfig-paths/register finds
# tsconfig.json and ../node_modules resolves.
ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "--disable-sigusr1", "--require", "/usr/local/lib/trek/container-preflight.cjs", "--require", "tsconfig-paths/register", "dist/index.js"]
