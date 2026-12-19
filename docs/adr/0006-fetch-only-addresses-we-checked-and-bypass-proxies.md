# ADR-0006: Fetch only addresses we checked, and bypass system proxies

- **Status:** Accepted
- **Date:** 2026-11-18
- **Supersedes:** none
- **Superseded by:** none

## Context

AI Extract fetches a page, its stylesheets and search results for an address a person types. The first
version checked the URL text against a short block list. Measured on ten test URLs, six that point inside
the machine or network were allowed: every IPv6 address, `*.localhost`, and carrier-grade-NAT addresses.
A host name that resolved to a private address was not caught, redirects were followed without a check,
and a response had no size limit.

## Decision

Every request, and every redirect hop, goes through the same steps: the URL is checked; the host name is
resolved and every address it returns must be public; the connection is made to those checked addresses
(so a second lookup cannot change the answer); system proxy settings are bypassed; redirects are followed
by hand, at most five; and a body is read only up to 2 MiB for a page and 512 KiB for a stylesheet.

## Options Considered

### Option A: Resolve, check, pin, follow redirects by hand, cap sizes — chosen
- Why it was chosen: it checks where the connection really goes, not what the URL text says.

### Option B: Keep checking the URL text only — rejected
- Why rejected: it was measured to miss six of ten cases, and cannot see what a name resolves to.

### Option C: Check once, then let the system resolver connect — rejected
- Why rejected: the name can resolve differently on the second lookup.

### Option D: Keep honoring system proxies and check the name — rejected
- Why rejected: with a proxy, the proxy resolves the name, so the address we checked is not where the
  request goes.
- What would make us reconsider: a way to check what a proxy connects to, or a user need that outweighs
  the restriction.

### Option E: Rely on an operating-system sandbox or egress filter — rejected for now
- Why rejected: the app is not sandboxed, and adopting the sandbox is a larger project.
- What would make us reconsider: adopting the macOS App Sandbox.

## Consequences

### Positive
- The tests cover the blocked and allowed address ranges, DNS answers, redirects and size limits, and a
  real DNS and TLS check can be run on demand.

### Negative
- Someone who can only reach the internet through a proxy cannot extract from a website.
- A public site chosen by whoever supplies the input is still fetched. That is the feature.
- Names that resolve to public addresses rely on the system resolver being honest.

## Compliance

All page and search fetches go through the guarded fetch in `src-tauri/src/ai/extractor.rs`. Do not add a
second HTTP path for pages, and do not turn proxy use back on without revisiting this record.

## Revisit When

The app is sandboxed, proxy users ask for support, or the guard is found to miss a case.
