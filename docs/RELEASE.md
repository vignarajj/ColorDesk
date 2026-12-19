# ColorDesk Manager 0.2.5 release checklist

This candidate remains private. No Developer ID signing or notarization is planned. Preserve quarantine and let macOS decide whether the user may open the app. Never distribute a package that silently bypasses Gatekeeper.

## Before sharing source

- [ ] Confirm the intended public history. Keep private history out of the public repository. Review the full history, binary assets, issues, CI logs and any releases before changing visibility. Use a reviewed clean public snapshot if those addresses should stay private.
- [ ] Review exceptions in the pnpm and Cargo audit configurations, including the removal of the SQLite exception under ADR-0008. Remove obsolete exceptions. Resolve any newly reported advisories.
- [ ] Enable private vulnerability reporting or provide a monitored security contact. Update SECURITY.md accordingly.
- [ ] Run the full CI suite with network access and both Rust targets. Review package licenses and bundled notices, including entries without root notices, vendored native code and font or icon attribution.

## Produce a candidate

Use the manual CI workflow on a reviewed commit. Alternatively run `scripts/release.sh 0.2.5` from a clean checkout on a Mac. Both paths use `scripts/package.sh`. No step automatically publishes anything. A candidate directory contains the universal DMG, SHA256SUMS, NOTICES.txt and Casks/colordesk-manager.rb. Keep these files together and record the source commit.

- [ ] Verify `shasum -a 256 -c SHA256SUMS` in that directory. Mount the DMG and verify the app version, architecture, icon, notices and menu bar launch. Record the actual machines and macOS versions tested.
- [ ] Exercise first launch, quit, relaunch, pin, global shortcut conflicts, native loupe, cancellation, copied HEX and PNG. Check keyboard navigation and VoiceOver.
- [ ] Test the previous database on a disposable user account. Verify existing swatches, themes and templates survive upgrade. Compare 101+ exported colors with the database. Test duplicate removal and restore on a copy.
- [ ] Test pasted CSS with Ollama stopped, then optional local Ollama and URL extraction. Confirm web search stays off by default.
- [ ] Record cold start, idle CPU, resident memory and search latency with 10,000 items. Paging limits rendered rows. The application still loads the matching records into memory.

## After owner approval

1. Publish the reviewed source and version tag. Upload the exact staged DMG, SHA256SUMS and notices to that release. Verify the anonymous download matches the recorded hash.
2. Copy the staged cask into Casks only after the asset is available. Use the existing project repository as a custom tap. No separate tap account is needed.
3. From a clean Mac without repository credentials run the README commands. Confirm the downloaded app retains quarantine. Check first open using [Apple’s guidance](https://support.apple.com/en-us/102445). If the build is damaged or rejected, stop distribution and investigate.
4. Test upgrade, normal uninstall and reinstall with retained data. Test zap only on a disposable account. If a release fails, revert the cask to a validated version and mark the affected release unavailable. Never replace an existing version’s DMG with different bytes.
5. Refresh screenshots and video from the final package. Change the landing page’s pending status and CTA only after the public install works. Check mobile and desktop layouts. Obtain final approval before Product Hunt submission.
