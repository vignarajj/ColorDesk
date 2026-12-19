#!/usr/bin/env bash
# The one definition of "the build is good". GitHub Actions only calls this script, so whatever
# passes here on your Mac passes there, and the other way round.
#
#   scripts/ci.sh                 run every stage, in order, and stop at the first failure
#   scripts/ci.sh fmt clippy      run only the named stages
#   scripts/ci.sh --list          list the stages
#
# macOS only: the app targets macOS, and the front-end tests run the app's SQL against the system
# /usr/bin/sqlite3.
set -euo pipefail

cd "$(dirname "$0")/.."

STAGES=(install fmt typecheck test-frontend build-frontend clippy test-rust audit)

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "scripts/ci.sh: '$1' is required but was not found. $2" >&2
    exit 127
  }
}

stage_install() {
  pnpm install --frozen-lockfile
}

stage_fmt() {
  (cd src-tauri && cargo fmt --check)
}

stage_typecheck() {
  ./node_modules/.bin/tsc --noEmit
}

stage_test_frontend() {
  pnpm test && scripts/test-release.sh
}

stage_build_frontend() {
  pnpm build
}

stage_clippy() {
  (cd src-tauri && cargo clippy --all-targets --locked -- -D warnings)
}

stage_test_rust() {
  (cd src-tauri && cargo test --locked)
}

# Advisories that were looked at and are tracked live in pnpm-workspace.yaml (auditConfig) and
# src-tauri/.cargo/audit.toml, each with a reason. Anything else fails here.
stage_audit() {
  need cargo-audit "Install it with: cargo install cargo-audit --locked"
  pnpm audit || return $?
  (cd src-tauri && cargo audit)
}

if [[ "${1:-}" == "--list" ]]; then
  printf '%s\n' "${STAGES[@]}"
  exit 0
fi

need node "Install Node (see package.json and the workflow for the version)."
need pnpm "Install the pnpm version named by \"packageManager\" in package.json."
need cargo "Install Rust with rustup; rust-toolchain.toml pins the version."

if [[ $# -gt 0 ]]; then
  selected=("$@")
else
  selected=("${STAGES[@]}")
fi

for name in "${selected[@]}"; do
  known=false
  for stage in "${STAGES[@]}"; do
    [[ "$stage" == "$name" ]] && known=true
  done
  if [[ "$known" == false ]]; then
    echo "scripts/ci.sh: unknown stage '$name'. Known stages: ${STAGES[*]}" >&2
    exit 2
  fi
done

started=$SECONDS
for name in "${selected[@]}"; do
  printf '\n==> %s\n' "$name"
  stage_started=$SECONDS
  if ! "stage_${name//-/_}"; then
    printf '\nscripts/ci.sh: stage "%s" FAILED\n' "$name" >&2
    exit 1
  fi
  printf '<== %s passed (%ss)\n' "$name" "$((SECONDS - stage_started))"
done

printf '\nAll %d stage(s) passed in %ss.\n' "${#selected[@]}" "$((SECONDS - started))"
