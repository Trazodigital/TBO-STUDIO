# ADR-0008 — Upstream wait for the Gemini token request

```yaml decision
id: ADR-0008
title: Bound the upstream Gemini token request at 5000 ms, one call
status: accepted
date: '2026-11-22'
decided_by: person
requirements:
- REQ-0150
- REQ-0193
question: How long may token-issuer wait for Gemini to create the ephemeral token before it answers an error?
why_you: It numbers the bounded wait of a high-criticality issuance path (threat token-source D), which the architecture left open.
context: The architecture promises a bounded wait with one call and no retry, and leaves the value to detailed design. No requirement sets a threshold. @google/genai 3.2.0 applies httpOptions.timeout per attempt and retries nothing by default, so with one attempt the timeout is the whole wait. The browser waits for the credential in voice-starting, whose own limit is an open item of the frontend.
options:
- name: 5000 ms
  pros:
  - Far above a normal token request, so few false timeouts.
  - Leaves room in a 10 s maxDuration for the bounded Loki push.
  cons:
  - A visitor may wait up to 5 s before voice fails back to capture.
- name: 3000 ms
  pros:
  - Faster failure for the visitor.
  cons:
  - More false timeouts on a cold or busy provider, each costing a manual retry.
- name: 10000 ms
  pros:
  - Almost no false timeouts.
  cons:
  - The visitor waits long for a failure, and maxDuration must grow to fit the Loki push.
choice: 5000 ms
consequences: gemini-token-source builds its client with httpOptions.timeout 5000 and sets no retry; an abort is answered 504 provider_timeout. maxDuration is 10 s (5 s upstream + 2 s push + margin).
```
