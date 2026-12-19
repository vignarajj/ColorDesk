# ADR-0002: Everything stays on this computer unless asked; web search is opt-in

- **Status:** Accepted
- **Date:** 2026-11-17
- **Supersedes:** none
- **Superseded by:** none

## Context

The app is built around a local model (Ollama) and a local database. Its brand extractor could also use a
web search (DuckDuckGo) to find evidence for a brand name, and the setting defaulted to it. That meant
whatever a person typed into AI Extract was sent to a search engine without their choosing it. The
Settings screen also offered a SearXNG option that was never implemented.

## Decision

Web search is off by default (Offline-Only Mode). DuckDuckGo is opt-in, and the Settings screen states
exactly what is sent and to whom beside the choice. A choice a person already saved is kept; a saved
SearXNG or unknown choice becomes offline. The app has no analytics, crash reporting or update check.

## Options Considered

### Option A: Offline by default, search opt-in with a disclosure — chosen
- Why it was chosen: it matches what a local-first app promises, and it makes the only outbound query
  something a person turned on.

### Option B: Keep DuckDuckGo on by default, with a disclosure — rejected
- Why rejected: a disclosure does not make a default into consent. The first extraction would already
  have sent the text.

### Option C: Remove web search altogether — rejected
- Why rejected: for a brand name with no website there is no other evidence to give the model.
- What would make us reconsider: the benefit being measured and found negligible. It was never
  measured; the plan only noted that search snippets rarely contain hex colors.

### Option D: Implement SearXNG as the private option — rejected
- Why rejected: it did not exist, and building a second search path was out of scope for 0.1.1. The
  option was removed.
- What would make us reconsider: a request for a self-hosted search.

## Consequences

### Positive
- A new install sends nothing anywhere except to the Ollama host the person configured.

### Negative
- A name with no website gets less evidence: the model answers from its own knowledge, and the result
  says so.
- People who had never touched the setting were moved from search to offline without being asked.

## Compliance

Any new outbound request must be off until the person turns it on, and must be described in Settings and
in the README's Privacy section.

## Revisit When

Search grounding is measured to matter, or a self-hosted search is wanted.
