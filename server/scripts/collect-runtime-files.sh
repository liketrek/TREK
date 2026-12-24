#!/bin/sh
# Lays kitinerary and the PostgreSQL client tools into a root filesystem tree
# that the final stage of the Dockerfile copies over its base.
#
#   collect-runtime-files.sh <out-dir> <base-packages> <path>...
#
# A file argument is an executable or a plugin that has to run in the final
# image: it is copied with every shared library it links against, as ldd
# resolves them here. A directory argument is data read at runtime and is
# copied whole. <base-packages> lists the packages the final stage already
# has installed, as `dpkg-query -W -f '${Package} ${Version}\n'` printed them
# before this stage installed anything; files they own are left out. This
# stage is built on top of the final stage's base, so its copy is the very
# file the binaries were linked against, and the script refuses to run if an
# install here changed the version of one of them.
#
# Only what is linked is copied, not the packages' declared dependencies:
# kitinerary's Qt depends on Mesa, LLVM, X11 and Wayland for drawing, none of
# which the offscreen platform it runs on ever loads. Every package a copied
# file comes from gets a status entry in /var/lib/dpkg/status.d and its
# copyright file, so image scanners and license audits still see it. dpkg
# itself does not read status.d, so apt in a derived image does not mistake
# these partial copies for installed packages.
set -eu

out=$1
base_packages=$2
shift 2

work=$(mktemp -d)
sort -u "$base_packages" > "$work/base-versions"
dpkg-query -W -f '${Package} ${Version}\n' | sort -u > "$work/now"
if [ -n "$(comm -23 "$work/base-versions" "$work/now")" ]; then
  echo "collect-runtime-files: installing here upgraded or removed packages of the base:" >&2
  comm -23 "$work/base-versions" "$work/now" >&2
  exit 1
fi
cut -d' ' -f1 "$work/base-versions" | sort -u > "$work/base"
: > "$work/files"
: > "$work/trees"

# "pkg:amd64, other: /path" -> one package name per line. dpkg also prints
# "diversion by pkg from: /path" lines, which name no owner.
owners() {
  { dpkg-query -S "$1" 2>/dev/null || true; } | grep -v '^diversion by ' \
    | sed 's|: /.*$||' | tr ',' '\n' | sed 's/^ *//; s/:.*$//' | grep . || true
}

owner() {
  # dpkg knows a file by the path its package installed it to, which may be
  # the /lib alias of /usr/lib, so both spellings are asked.
  found=$(owners "$1" | head -1)
  if [ -z "$found" ]; then found=$(owners "$(realpath "$1")" | head -1); fi
  echo "$found"
}

in_base() {
  [ -n "$1" ] && grep -Fqx "$1" "$work/base"
}

for arg in "$@"; do
  if [ -d "$arg" ]; then
    echo "$arg" >> "$work/trees"
    continue
  fi
  [ -e "$arg" ] || { echo "collect-runtime-files: $arg does not exist" >&2; exit 1; }
  echo "$arg" >> "$work/files"
  # A static binary makes ldd fail with "not a dynamic executable": nothing to add.
  if ! ldd "$arg" > "$work/ldd" 2>&1; then
    grep -q 'not a dynamic executable' "$work/ldd" || { cat "$work/ldd" >&2; exit 1; }
    continue
  fi
  if grep -q 'not found' "$work/ldd"; then
    echo "collect-runtime-files: $arg links a library that is not installed:" >&2
    grep 'not found' "$work/ldd" >&2
    exit 1
  fi
  # "libfoo.so.1 => /usr/lib/.../libfoo.so.1 (0x...)"; the loader and the vDSO have no arrow.
  awk '$2 == "=>" && $3 ~ /^\// { print $3 }' "$work/ldd" >> "$work/files"
done

sort -u "$work/files" -o "$work/files"
: > "$work/packages"

copy() {
  # Resolve the directory, not the file: /lib is a link to /usr/lib, and
  # copying a real /lib directory would replace that link.
  dir=$(realpath "$(dirname "$1")")
  mkdir -p "$out$dir"
  cp -a "$1" "$out$dir/"
}

while IFS= read -r file; do
  pkg=$(owner "$file")
  if in_base "$pkg"; then continue; fi
  # A versioned link (libfoo.so.1) and the file it names both have to exist.
  copy "$file"
  if [ -L "$file" ]; then copy "$(realpath "$file")"; fi
  if [ -n "$pkg" ]; then echo "$pkg" >> "$work/packages"; fi
done < "$work/files"

while IFS= read -r tree; do
  dir=$(realpath "$tree")
  mkdir -p "$out$(dirname "$dir")"
  cp -a "$dir" "$out$(dirname "$dir")/"
  # dpkg answers a directory with every package that installed into it
  # ("a, b: /usr/share/mime"). Files a maintainer script generated there
  # (mime.cache) belong to no package and come along regardless.
  owners "$dir" | while IFS= read -r pkg; do
    if [ -n "$pkg" ] && ! in_base "$pkg"; then echo "$pkg"; fi
  done >> "$work/packages"
done < "$work/trees"

mkdir -p "$out/var/lib/dpkg/status.d"
sort -u "$work/packages" | while IFS= read -r pkg; do
  echo "collect-runtime-files: $pkg"
  dpkg-query -s "$pkg" > "$out/var/lib/dpkg/status.d/$pkg"
  if [ -f "/usr/share/doc/$pkg/copyright" ]; then
    mkdir -p "$out/usr/share/doc/$pkg"
    cp "/usr/share/doc/$pkg/copyright" "$out/usr/share/doc/$pkg/"
  fi
done

rm -rf "$work"
