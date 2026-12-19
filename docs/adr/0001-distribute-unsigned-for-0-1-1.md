# ADR-0001: Distribute the app unsigned for 0.1.1

- **Status:** Accepted
- **Date:** 2026-11-17
- **Supersedes:** none
- **Superseded by:** [0.2.1 release policy](../RELEASE.md). Historical only. The current cask preserves quarantine.

## Context

The app is distributed as a `.dmg` through a Homebrew cask. It is not signed with a Developer ID
certificate and not notarized, so Gatekeeper refuses to open a downloaded copy until the quarantine
attribute is removed. The cask removes it after install (`xattr -cr`), and the README tells people who
install the `.dmg` by hand to do the same. The release had no `depends_on`, `zap` or caveats, and a
user could not tell from the cask that the app was unsigned.

## Decision

0.1.1 stays unsigned. The cask and the README say so plainly, with the exact command and what it does.
This is a deliberate, temporary position and not a security recommendation.

## Options Considered

### Option A: Keep unsigned, with explicit caveats — chosen
- How it works: the cask strips quarantine; the README and cask caveats explain it.
- Why it was chosen: it needs no certificate, no secret in CI, and no paid account, and the release
  can go out now.

### Option B: Sign with a Developer ID and notarize — rejected for 0.1.1
- How it would work: a signing identity in the build, `notarytool` in the release job, a stapled `.dmg`.
- Why rejected: it needs a paid Apple Developer membership and a signing secret in CI, and neither was
  in place. Whether a membership was available was not recorded.
- What would make us reconsider: a Developer ID becoming available, or the app being offered to people
  who cannot be asked to bypass Gatekeeper.

### Option C: Ad-hoc sign (`codesign -s -`) — rejected
- Why rejected: an ad-hoc signature does not make Gatekeeper accept a downloaded app, so the quarantine
  step stays and nothing is gained.

### Option D: Build from source only — rejected
- Why rejected: the cask and `.dmg` are the intended install path and already exist.
- What would make us reconsider: if the unsigned install is judged too risky to offer at all.

## Consequences

### Positive
- No cost, no signing secrets, nothing blocking a release.

### Negative
- Everyone who installs through the cask has Gatekeeper's check removed for this app. That weakens the
  protection macOS gives, and relies on trusting the download source.
- Newer macOS versions may tighten the rules around unsigned apps, and the install would stop working.

### Neutral / accepted trade-offs
- The first launch may still show a prompt that the user has to accept.

## Compliance

The README and the cask must keep stating that the app is unsigned and why the quarantine step exists.
Do not describe the build as signed or verified anywhere.

## Revisit When

A Developer ID is available, a release is meant for a wider audience, or macOS stops honoring the
quarantine removal.
