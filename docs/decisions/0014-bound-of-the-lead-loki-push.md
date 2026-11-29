# ADR-0014 — Bound of lead-submitter's Loki push

```yaml decision
id: ADR-0014
title: Bound lead-submitter's Loki push at min(2000 ms, getDeadline())
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0078
question: How long may lead-submitter's push of its events to Loki run after the response is sent?
why_you: A high-criticality requirement says a failing or hanging log receiver never changes or delays the commercial answer.
context: ADR-0011 bounds token-issuer's push; lead-submitter has the same structure but its own requirement and a longer upstream wait (8 s, ADR-0006). The push runs in waitUntil after the response, so it cannot delay the answer, but waitUntil shares the function timeout and is cancelled with it. getDeadline() of @vercel/functions says how much time is left.
options:
- name: min(2000 ms, getDeadline())
  pros:
  - Bounded even when Loki hangs, and never past the function deadline.
  - The same rule as token-issuer, one sink behaviour to test and operate.
  cons:
  - A Loki slower than 2 s loses the submission's events.
- name: getDeadline() only
  pros:
  - Gives Loki all remaining time.
  cons:
  - A hanging Loki keeps every instance busy to the deadline.
choice: min(2000 ms, getDeadline())
consequences: lead-log-sink aborts its one push at min(2000 ms, time left); a time left of 0 skips it; failures are swallowed and never retried. maxDuration 12 s leaves room for the 8 s upstream wait plus the push (lead-submitter D7).
```
