#!/usr/bin/env bash
# Prepares a release: sets the version everywhere it lives from one argument, runs every check, builds
# the universal (Apple silicon and Intel) app, and puts the disk image's checksum in a staged cask.
#
#   scripts/release.sh 0.2.5               set the version, check, build, update the cask checksum
#   scripts/release.sh 0.2.5 --skip-build  set the version and check, but do not build (to try a bump)
#
# It changes files in the working tree and nothing else: it never commits, tags, pushes or publishes.
# Those stay deliberate steps, printed at the end. macOS only.
set -euo pipefail

cd "$(dirname "$0")/.."

version="${1:-}"
skip_build=false
[[ "${2:-}" == "--skip-build" ]] && skip_build=true

if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "usage: scripts/release.sh <major.minor.patch> [--skip-build]" >&2
  exit 2
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "scripts/release.sh: the working tree has uncommitted changes. Commit or stash them first," >&2
  echo "so the release commit contains only the version change." >&2
  exit 1
fi

echo "==> setting the version to $version"
# Each file's first match is the project's own version (dependencies are written differently).
perl -0pi -e 's/("version":\s*")[^"]+(")/${1}'"$version"'${2}/' package.json
perl -0pi -e 's/^(version\s*=\s*")[^"]+(")/${1}'"$version"'${2}/m' src-tauri/Cargo.toml
perl -0pi -e 's/("version":\s*")[^"]+(")/${1}'"$version"'${2}/' src-tauri/tauri.conf.json
# Cargo.lock records the version of the app's own package too.
(cd src-tauri && cargo update --workspace --offline >/dev/null 2>&1) || {
  echo "scripts/release.sh: could not update Cargo.lock offline" >&2
  exit 1
}

echo "==> running every check"
scripts/ci.sh

if [[ "$skip_build" == true ]]; then
  echo
  echo "Skipped the build. The version is $version in the app manifests (git diff shows them)."
  exit 0
fi

echo "==> building the universal app"
rustup target add aarch64-apple-darwin x86_64-apple-darwin
scripts/package.sh
