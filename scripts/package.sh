#!/usr/bin/env bash
# Build locally or in Actions. Never publish and never read an earlier DMG.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
bundle=src-tauri/target/universal-apple-darwin/release/bundle
dmg="$bundle/dmg/ColorDesk Manager_${version}_universal.dmg"
asset="ColorDesk.Manager_${version}_universal.dmg"
out="release/v$version"
if [[ -e "$out" ]]; then
  echo "Move the previous $out aside before building again." >&2
  exit 1
fi
mkdir -p release
stage=$(mktemp -d release/.candidate.XXXXXX)
trap 'rm -rf "$stage"' EXIT
# Keep a previous same-version build for inspection, even if this build fails.
if [[ -f "$dmg" ]]; then
  previous=$(mktemp -d release/previous.XXXXXX)
  mv "$dmg" "$previous/"
fi
pnpm tauri build --target universal-apple-darwin --config '{"bundle":{"resources":["NOTICES.txt"]}}'
[[ -s "$dmg" ]] || { echo "Missing $dmg" >&2; exit 1; }
hdiutil verify "$dmg"
app="$bundle/macos/ColorDesk Manager.app/Contents"
archs=$(lipo -archs "$app/MacOS/colordesk-manager")
for required in arm64 x86_64; do
  if [[ " $archs " != *" $required "* ]]; then
    echo "Missing $required in app binary (found: $archs)" >&2
    exit 1
  fi
done
[[ "$(plutil -extract CFBundleShortVersionString raw "$app/Info.plist")" == "$version" ]]
cmp src-tauri/NOTICES.txt "$app/Resources/NOTICES.txt"
cp "$dmg" "$stage/$asset"
(cd "$stage" && shasum -a 256 "$asset" > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
sum=$(awk '{print $1}' "$stage/SHA256SUMS")
mkdir "$stage/Casks"
cask="$stage/Casks/colordesk-manager.rb"
sed -E -e "s/^  version .*/  version \"$version\"/" -e "s/^  sha256 .*/  sha256 \"$sum\"/" scripts/colordesk-manager.rb.in > "$cask"
ruby -c "$cask"
grep -Fxq "  version \"$version\"" "$cask"
grep -Fxq "  sha256 \"$sum\"" "$cask"
grep -Fq '/v#{version}/ColorDesk.Manager_#{version}_universal.dmg"' "$cask"
cp src-tauri/NOTICES.txt "$stage/"
mv "$stage" "$out"
echo "Prepared $out for review. Nothing published."
