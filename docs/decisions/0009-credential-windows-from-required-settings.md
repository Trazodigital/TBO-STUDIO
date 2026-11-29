# ADR-0009 — Credential windows come from required settings

```yaml decision
id: ADR-0009
title: Both credential windows are required settings with no default, the session start window not above the expiry
status: accepted
date: '2026-11-22'
decided_by: person
requirements:
- REQ-0086
question: Where do the credential's session start window and expiry come from, and what happens when they are missing?
why_you: A high-criticality requirement forbids presuming unverified expirations, such as the provider's one-minute default.
context: Gemini ephemeral tokens carry expireTime (when the token stops working) and newSessionExpireTime (until when a session may be opened with it); the provider defaults the second to one minute. REQ-0086 says the product uses a configured window without imposing a minute. A start window longer than the expiry could never be honoured.
options:
- name: required settings, no default, unconfigured if invalid
  pros:
  - Nothing is presumed; the operator states both values.
  - A start window above the expiry is caught at cold start.
  cons:
  - A deployment without them has no voice until they are set.
- name: settings with a built-in default
  pros:
  - Voice works on a deployment with no settings.
  cons:
  - The default is itself a presumed window, which the requirement forbids.
- name: omit both and use the provider's defaults
  pros:
  - No settings at all.
  cons:
  - Imposes the provider's one-minute start window, exactly what the requirement rules out.
choice: required settings, no default, unconfigured if invalid
consequences: GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS and GEMINI_TOKEN_EXPIRY_SECONDS are required, integers 1..86400; missing, invalid, or a start window greater than the expiry puts token-issuer in unconfigured (503 voice_unavailable). Each has a unit test showing it.
```
