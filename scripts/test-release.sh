#!/usr/bin/env bash
# Offline regression checks. All fake tools and fixtures stay in a throwaway directory.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cp -R scripts package.json "$work/"
cd "$work"
export PATH="$work/bin:$PATH"
for tool in cargo cargo-audit pnpm; do
  printf '#!/bin/bash\nexit 0\n' > "bin/$tool"
done
printf '#!/bin/bash\nexit 1\n' > bin/pnpm
chmod +x bin/*
if scripts/ci.sh audit >audit.log 2>&1; then echo "Ignored pnpm failure"; exit 1; fi
grep -q 'stage "audit" FAILED' audit.log
version=$(node -p "require('./package.json').version")
export version
export bundle=src-tauri/target/universal-apple-darwin/release/bundle
mkdir -p "$bundle/dmg"
echo old > "$bundle/dmg/ColorDesk Manager_${version}_universal.dmg"
echo earlier > "$bundle/dmg/ColorDesk Manager_0.1.0_universal.dmg"
printf '#!/bin/bash\nexit 0\n' > bin/pnpm
if scripts/package.sh >package.log 2>&1; then echo "Accepted stale image"; exit 1; fi
grep -q "Missing .*_${version}_universal.dmg" package.log
cat > bin/pnpm <<'MOCK'
#!/bin/bash
set -eu
echo candidate > "$bundle/dmg/ColorDesk Manager_${version}_universal.dmg"
mkdir -p "$bundle/macos/ColorDesk Manager.app/Contents/Resources"
echo notices > src-tauri/NOTICES.txt
cp src-tauri/NOTICES.txt "$bundle/macos/ColorDesk Manager.app/Contents/Resources/"
MOCK
cp bin/cargo bin/hdiutil
cat > bin/lipo <<'MOCK'
#!/bin/bash
[[ $# == 2 && $1 == -archs && $2 == "$bundle/macos/ColorDesk Manager.app/Contents/MacOS/colordesk-manager" ]] || exit 2
echo "${TEST_ARCHS:-x86_64 arm64}"
MOCK
printf '#!/bin/bash\necho "$version"\n' > bin/plutil
chmod +x bin/*
if TEST_ARCHS=arm64 scripts/package.sh >thin.log 2>&1; then echo "Accepted thin binary"; exit 1; fi
grep -q 'Missing x86_64 in app binary' thin.log
scripts/package.sh
cd "release/v$version"
shasum -a 256 -c SHA256SUMS
grep -Fq 'https://github.com/vignarajj/ColorDesk/releases/download/v#{version}/ColorDesk.Manager_#{version}_universal.dmg' Casks/colordesk-manager.rb
grep -Fxq "  version \"$version\"" Casks/colordesk-manager.rb
grep -Fq "$(cut -d' ' -f1 SHA256SUMS)" Casks/colordesk-manager.rb
