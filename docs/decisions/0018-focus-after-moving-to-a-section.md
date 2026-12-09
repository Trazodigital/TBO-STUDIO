# ADR-0018 — Focus after moving to a section

```yaml decision
id: ADR-0018
title: Move the keyboard focus to the section a link, an arrow or the menu leads to
status: accepted
date: '2026-12-08'
decided_by: person
requirements:
- REQ-0212
- REQ-0223
- REQ-0235
- REQ-0243
question: When the visitor uses a link, an arrow or the menu to go to a section, should the keyboard focus move with the page to that section?
why_you: A requirement of high criticality asks that a visitor using only the keyboard reaches the inquiry section and can type in its first field.
context: The internal links, the arrows of panels 2 and 3 and the menu's links move the page with a scroll of its own (page-scroller), so the browser's native jump to the anchor, which also moves the focus, does not happen. Without a rule the focus stays on the link, the arrow or the button that opened the menu, far from the section now on screen. Below 1024 px the navbar has only the hamburger, so a keyboard visitor reaches the inquiry through the menu or by tabbing through the panels. Focus inside the inquiry section counts as interacting with it, which suspends automatic centring.
options:
- name: to the section reached
  pros:
  - The next Tab after FORMULARIO & VOZ, an arrow or a menu choice lands on the inquiry's first field, name
  - A screen reader announces the section that is now on screen
  - No field is entered by itself, so no on-screen keyboard opens on a phone
  cons:
  - A keyboard visitor presses Tab once more before typing
  - With the focus inside the inquiry, automatic centring stays suspended until the visitor presses outside it
- name: to the first field of the inquiry
  pros:
  - After FORMULARIO & VOZ or an arrow the visitor can type at once
  cons:
  - On a phone the on-screen keyboard opens on every arrow or link to the inquiry, covering half of it
  - The other three sections have no field, so the rule differs per section
- name: stays where it was
  pros:
  - Nothing moves the focus behind the visitor's back
  cons:
  - A keyboard visitor must Tab through the navbar and the panels again to reach the section shown on screen
  - After a menu choice the focus returns to the hamburger at the top of the page while the page shows another section
choice: to the section reached
consequences: page-scroller, after moving to a section, focuses that section's element (tabindex -1, no visible ring) without scrolling again; the next Tab reaches the section's first control. Reaching the inquiry this way counts as interacting with it until the visitor presses outside it.
change_request: 44
```
