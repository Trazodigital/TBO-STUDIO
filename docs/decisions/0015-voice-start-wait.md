# ADR-0015 — Bound of the voice start

```yaml decision
id: ADR-0015
title: Bound the voice start at 15000 ms from permission granted to context sent
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0091
- REQ-0112
question: How long may the frontend wait, once the microphone is allowed, for the credential, the Gemini connection and its setup before it gives up and returns the visitor to the form?
why_you: Without a bound a hung start never fails, so the release of resources and the return to manual capture that two high-criticality requirements demand would never happen.
context: The architecture leaves this wait open. The start makes one credential request, bounded upstream at 5000 ms by token-issuer (ADR-0008) plus the function's own start, then one WebSocket handshake and Gemini's setup confirmation, which on a mobile network can take a few seconds more. The permission prompt waits on the visitor and is not part of the bound. While the start runs, the orb shows solving and the visitor can still type.
options:
- name: 15000 ms
  pros:
  - Covers the 5000 ms credential bound with room for a cold function, the handshake and the setup on a slow network.
  - A hung start gives the form back within 15 s.
  cons:
  - A start slower than 15 s, which would have worked, fails and the visitor must press the mic again.
- name: 10000 ms
  pros:
  - A hung start gives the form back sooner.
  cons:
  - Leaves about 5 s after the credential bound for the cold start, handshake and setup, so honest starts on slow networks fail more often.
- name: 30000 ms
  pros:
  - Almost no honest start fails for time.
  cons:
  - A visitor may wait half a minute in front of a spinning orb before learning voice failed.
choice: 15000 ms
consequences: voice-session aborts the credential request, the connection and the setup with one AbortController at 15000 ms after the microphone opens, releases every resource, and returns to capture with the data kept and the failure start_timeout.
```
