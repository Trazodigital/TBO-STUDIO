# ADR-0013 — Shared secret in the webhook body

```yaml decision
id: ADR-0013
title: Send a required shared secret in the body of every webhook delivery
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0163
- REQ-0200
question: Should lead-submitter send a secret in each delivery so the Apps Script receiver only writes rows that came through the server's validation?
why_you: It decides whether the server validation and formula neutralization, both of high criticality, can be skipped by anyone who learns the webhook URL.
context: The Apps Script Web App accepts a POST from anyone who has its URL. The URL lives only in the server's environment, but it is also shown in the script's deployment dialog to every editor and is easy to paste into a test. doPost(e) cannot read headers, so a secret has to travel in the JSON body (architecture, Apps Script). The receiver script lives outside this repository; its check is verified by configuration review.
options:
- name: Required shared secret in the body
  pros:
  - A leaked URL alone cannot write rows that skip validation and neutralization.
  - Rotating the secret does not need a new Apps Script deployment.
  cons:
  - One more required setting, and the receiver script must check it.
  - Both values live in the same server environment, so a leak of that environment exposes both.
- name: The URL alone
  pros:
  - Nothing more to configure or to check in the receiver.
  cons:
  - Whoever sees the URL can write unvalidated rows, formulas included, straight into the sheet.
choice: Required shared secret in the body
consequences: LEAD_WEBHOOK_SECRET is a required setting; missing or blank puts lead-submitter in unconfigured. lead-webhook-client adds it as the secret field of the JSON body, never in the URL or a header, and never logs it. The receiver must refuse a body without the right secret with a JSON error, which lead-submitter answers as 502 delivery_failed (ADR-0005).
```
