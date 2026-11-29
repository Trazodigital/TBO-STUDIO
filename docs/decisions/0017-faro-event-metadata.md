# ADR-0017 — What the Faro events carry

```yaml decision
id: ADR-0017
title: Send Faro events with only the allowlisted attributes and the app name
status: accepted
date: '2026-11-29'
decided_by: person
requirements:
- REQ-0179
- REQ-0182
- REQ-0189
question: Besides the event name, its requirement, correlation id and outcome, should the Faro events carry the metadata the SDK adds by default — page address, browser, session and user?
why_you: Three high-criticality security requirements forbid personal data in any event, and the SDK's metadata is the one part of each event the product does not write itself.
context: Faro's web SDK adds metadata to every item it sends, such as the page URL, the browser and a session identifier, and with its default instrumentations it also captures errors, console output, web vitals and requests. The architecture already calls for an allowlist enforced in beforeSend. The product writes the attributes itself and they hold only codes; the metadata is filled by the SDK. Telemetry drives no business decision.
options:
- name: Only the allowlisted attributes and the app name
  pros:
  - Nothing reaches the collector that the product did not write, so the zero-leak check covers every byte sent.
  - No session identifier links a visitor's events across visits.
  cons:
  - Events cannot be filtered by browser or page when diagnosing a failure.
- name: The allowlisted events with the SDK's default metadata
  pros:
  - Browser and page help to diagnose a failure that happens on one kind of device.
  cons:
  - The page URL can carry query parameters the product does not control, and the session id links a visitor's events; both are outside the canary check.
choice: Only the allowlisted attributes and the app name
consequences: flow-telemetry initializes Faro with no instrumentations and session tracking off, and its beforeSend drops every item that is not an allowlisted tbo event and strips the item's metadata down to the app name.
```
