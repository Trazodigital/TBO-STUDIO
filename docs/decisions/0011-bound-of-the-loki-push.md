# ADR-0011 — Bound of the Loki push after the response

```yaml decision
id: ADR-0011
title: Bound token-issuer's Loki push at min(2000 ms, getDeadline())
status: accepted
date: '2026-11-22'
decided_by: person
requirements:
- REQ-0087
- REQ-0198
question: How long may token-issuer's push of its events to Loki run after the response is sent?
why_you: Two high-criticality requirements say that logging never blocks or changes the authorization answer.
context: The push runs in waitUntil after the response, so it cannot delay the answer; but waitUntil shares the function timeout and is cancelled with it, so an unbounded push to a slow Loki could keep the instance busy until it is killed. getDeadline() of @vercel/functions says how much time is left.
options:
- name: min(2000 ms, getDeadline())
  pros:
  - Bounded even when Loki hangs, and never past the function deadline.
  - Enough for one HTTPS push to Grafana Cloud.
  cons:
  - A Loki slower than 2 s loses the request's events.
- name: getDeadline() only
  pros:
  - Gives Loki all remaining time.
  cons:
  - A hanging Loki keeps every instance busy to the deadline.
- name: no push, standard output only
  pros:
  - Nothing to bound.
  cons:
  - Events never reach Loki, which the requirement asks for.
choice: min(2000 ms, getDeadline())
consequences: token-log-sink aborts its one push at min(2000 ms, time left); a time left of 0 skips it; failures are swallowed and never retried. maxDuration 10 s leaves room for the 5 s upstream wait plus the push.
```
