# ADR-0020 — A video that neither plays nor fails

```yaml decision
id: ADR-0020
title: The presentation's telemetry waits for the video's own events, with no time bound
status: accepted
date: '2026-12-08'
decided_by: agent
requirements:
- REQ-0260
context: REQ-0260 asks for tbo.presentacion.start at each page load and then tbo.presentacion.end when the video plays, or tbo.presentacion.error with a code when it does not load or the browser blocks it. A missing file or a refused autoplay gives an event (error, or play() rejected), but a load that stalls on a slow network may give none for a long time, then play or fail.
options:
- name: no time bound
  pros:
  - Each event says what the video really did; a slow load that plays later is an end, not an error
  - No duration to invent that no requirement gives
  cons:
  - A load that stalls for good emits only the start, with no end or error
- name: error video_timeout after 15 s
  pros:
  - Every page load closes its attempt within 15 s
  cons:
  - A video that starts after 15 s on a slow network is reported as failed although it plays
  - A third failure code and a duration no requirement or person gave
choice: no time bound
consequences: landing-page records end or error only on background-video's first outcome (playing, error, or play() refused with NotAllowedError); a page load emits one or two presentation events. A stalled load leaves the attempt open, which telemetry can see as a start without an end.
not_critical: Only which presentation event a stalled load emits; REQ-0260 is of medium criticality, and the high requirements REQ-0266 and REQ-0267 hold either way, since no event carries a value of the inquiry and none is ever awaited.
where:
- docs/design/frontend.md:992
change_request: 44
```
