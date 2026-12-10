# ADR-0019 — When the visitor has stopped scrolling

```yaml decision
id: ADR-0019
title: The visitor has stopped scrolling after 150 ms without a scroll event
status: accepted
date: '2026-12-08'
decided_by: agent
requirements:
- REQ-0224
- REQ-0219
context: Automatic centring runs when the visitor stops (REQ-0224), and from panel 3 a downward gesture scrolls natively and is centred at the stop (REQ-0219). The browser's scrollend event marks the end of a scroll where it exists, but Safari does not fire it; a pause in scroll events works everywhere but is a guess at intent. Too short a pause centres a visitor who only slowed down; too long a one feels late.
options:
- name: 150 ms without a scroll event
  pros:
  - Works the same in every browser the page supports, Safari included
  - Short enough to feel like a snap, long enough to skip the gaps inside one wheel or swipe
  cons:
  - A visitor who pauses 150 ms mid-scroll in a section that fits is centred
- name: the browser's scrollend event
  pros:
  - The browser knows when its own scroll, inertia included, has ended
  cons:
  - Safari fires no scrollend, so its visitors would never get centring
- name: 400 ms without a scroll event
  pros:
  - Almost no visitor is centred while still reading on
  cons:
  - The centring arrives late, after the visitor has started to read where the page stopped
choice: 150 ms without a scroll event
consequences: page-scroller restarts a 150 ms timer on every scroll event of the visitor's and evaluates centring when it fires; its own glides, jumps and centrings do not count. Centring is still skipped for a taller section, while interacting with the inquiry, with reduced motion, with the menu open and at the end of the page.
not_critical: Only when a section that fits is centred, never whether; the high requirements REQ-0226 and REQ-0227 hold for any pause, since a taller section or an interaction with the inquiry is never centred, and REQ-0224 and REQ-0219 are of medium criticality.
where:
- docs/design/frontend.md:1064
- docs/design/frontend.md:1017
change_request: 44
```
