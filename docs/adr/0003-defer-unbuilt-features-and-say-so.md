# ADR-0003: Document unbuilt features as "not yet available" instead of building them for 0.1.1

- **Status:** Accepted
- **Date:** 2026-11-17
- **Supersedes:** none
- **Superseded by:** none

## Context

Early notes, the README and the interface promised more than the code did: a gradient scanner that reads
a line of pixels (ScreenCaptureKit), automatic stop simplification (a tested Ramer-Douglas-Peucker
routine that nothing called), tens of thousands of color names (the code has 57 anchors and a fallback),
Ollama-assisted naming (the persona setting only affected the extractor), a SearXNG search, and a JSON
backup of the whole app. Someone reading the docs would expect all of it.

## Decision

None of these was built for 0.1.1. The interface was relabeled (the "Vector-Line Gradient Scanner" became
the "Gradient Builder"), the SearXNG option was removed, the persona setting was labeled as an AI Extract
setting, and the README has a "Not yet available" section. The unwired simplifier stays in the code.

## Options Considered

### Option A: Correct the claims, defer the features — chosen
- Why it was chosen: it makes the docs true now, at small cost, and keeps the larger features for a
  version where they can be built properly.

### Option B: Build them now — rejected
- Why rejected: the scanner needs Screen Recording permission and a new interaction design; a real
  name list and a full backup are each their own feature. None was asked for.
- What would make us reconsider: any of them becoming a stated goal for 0.2.

### Option C: Delete the unwired simplifier — rejected
- Why rejected: it is tested, and a scanner would need it.

### Option D: Leave the claims alone — rejected
- Why rejected: the documentation would be false.

## Consequences

### Positive
- The README, the interface and the code agree, and a test fails if a registered command is unused or an
  unbuilt feature is named as a feature.

### Negative
- People expecting those features will not find them.
- One tested module (the simplifier) is dead code until the scanner exists.

## Compliance

A feature is described as available only when a code path exists for it. Unbuilt ideas belong in
"Not yet available".

## Revisit When

The gradient scanner, a larger name list, or a full backup is scheduled.
