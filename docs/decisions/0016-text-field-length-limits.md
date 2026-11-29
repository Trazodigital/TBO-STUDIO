# ADR-0016 — Length limits of the text fields

```yaml decision
id: ADR-0016
title: Limit name to 120, phone to 40, company to 120, email to 254 and message to 4000 characters
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0070
- REQ-0099
question: Should the form limit how much the visitor can type in each text field, so that a valid brief never exceeds the 32768-byte body limit of /api/lead?
why_you: Without limits a long message is refused with a 413 the visitor cannot fix by correcting a field, and a voice value of any length would be accepted; both high-criticality requirements depend on what counts as a valid value.
context: ADR-0012 caps the body at 32768 bytes, and lead-submitter left the per-field limits to this design (its D2). No requirement numbers them. A character typed in a browser field is one or two UTF-16 code units and takes at most 6 bytes once JSON-escaped, so the limits bound the body in the worst case. The limits are counted in UTF-16 code units, as the browser's maxLength counts them. The same limits apply to values proposed by voice.
options:
- name: Limits on every text field
  pros:
  - The largest possible brief is under 27,500 bytes, so a valid brief never gets a 413.
  - A voice value longer than its field is refused like any invalid value.
  - Four thousand characters still hold a message of more than a page.
  cons:
  - A visitor cannot type past the limit and must shorten the text.
- name: A limit on the message only, 4000
  pros:
  - Fewer limits to explain.
  cons:
  - A pasted or dictated name, phone or company of any length can still push the body past 32768 bytes.
- name: No limits
  pros:
  - The visitor is never stopped while typing.
  cons:
  - A long message gets a 413 that no correction of the visible fields explains.
  - A voice value of any length is accepted.
choice: Limits on every text field
consequences: field-catalog holds the limits name 120, phone 40, company 120, email 254 and message 4000; each input carries its maxLength, and field-validator answers too_long for a longer value, typed or proposed by voice. lead-submitter's D2 is closed; it keeps no per-field limit of its own.
```
