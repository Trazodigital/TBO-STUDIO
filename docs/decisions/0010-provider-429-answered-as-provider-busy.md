# ADR-0010 — A Gemini 429 is answered as provider_busy

```yaml decision
id: ADR-0010
title: Answer a Gemini 429 with a generic 503 provider_busy
status: accepted
date: '2026-11-22'
decided_by: person
requirements:
- REQ-0086
question: What does token-issuer answer the browser when Gemini refuses the token request with 429?
why_you: A high-criticality requirement says a 429 must not be blamed on a particular cause such as three sessions.
context: A 429 from Gemini may mean a rate limit, a quota or something else; the product cannot tell which. The browser only needs to know voice is not available now and the manual form goes on. Forwarding 429 would make the browser think it is itself rate limited, and the WAF rule already answers 429 for that case.
options:
- name: 503 provider_busy
  pros:
  - Names no cause, as the requirement asks.
  - Keeps 429 for the product's own rate limit, so the two are told apart.
  cons:
  - The browser cannot tell a provider limit from another temporary outage.
- name: forward 429
  pros:
  - Preserves the provider's status.
  cons:
  - Mixes the provider's limit with the WAF's own 429 to the visitor.
- name: 502 provider_error like any failure
  pros:
  - One error code fewer.
  cons:
  - Loses that the failure is temporary, which telemetry can use.
choice: 503 provider_busy
consequences: gemini-token-source classifies HTTP 429 as busy; token-response answers 503 {"error":"provider_busy"}; the log event carries outcome provider_busy and no guessed cause.
```
