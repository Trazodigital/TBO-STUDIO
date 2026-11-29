# ADR-0012 — Body size limit of the lead request

```yaml decision
id: ADR-0012
title: Refuse a lead request body larger than 32768 bytes
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0069
- REQ-0200
question: How large may the body of a brief sent to /api/lead be before lead-submitter refuses it?
why_you: It decides which payloads count as invalid and never reach the webhook, which two high-criticality validation requirements govern.
context: ADR-0004 keeps a body size limit in the product against spam, but no requirement numbers it, and no field of the brief has a maximum length. Vercel itself accepts up to 4.5 MB. The nine fields are short except the optional message. Each value becomes a Google Sheets cell, whose limit is 50000 characters; a larger value makes the receiver fail, which the visitor sees as a retryable error that can never succeed.
options:
- name: 32768 bytes
  pros:
  - Keeps every value under the 50000-character cell limit, so an accepted brief always fits the sheet.
  - Room for a message of several pages of text.
  cons:
  - A visitor who pastes more than about 32 KB gets a 413, while the form sets no maxLength to warn them.
- name: 8192 bytes
  pros:
  - Less work and memory for scripted spam.
  cons:
  - A long but honest message is refused more often.
- name: The platform's 4.5 MB
  pros:
  - No limit of the product's own to choose or explain.
  cons:
  - A message over 50000 characters reaches the sheet and fails there, a retry loop that never succeeds.
  - More work per spam request.
choice: 32768 bytes
consequences: lead-request-guard answers 413 body_too_large for a Content-Length or a read body above 32768 bytes, before parsing and without calling the webhook. No per-field length limit is added. The frontend's design must decide whether the message field warns before the limit (lead-submitter D2).
```
