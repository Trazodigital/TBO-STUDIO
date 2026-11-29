# Configuration

The environment variables the product's code reads, declared with the detailed
design (validate_env_config_skill). A required variable that is missing or
invalid puts its function in mode `unconfigured` at cold start: every request
is answered with an error and no upstream service is called. Examples are
never real secrets.

## token-issuer

See [docs/design/token-issuer.md](design/token-issuer.md#units), unit
`issuer-config`.

```yaml env_variable
name: GEMINI_API_KEY
description: The permanent Gemini API key token-issuer uses, on the server only, to create ephemeral credentials. Never logged, never sent to the browser.
required: true
example: example-gemini-api-key-not-real
valid: Any non-blank string; missing or blank puts token-issuer in unconfigured (503 voice_unavailable, Gemini never called).
```

```yaml env_variable
name: GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS
description: Seconds, from issuance, within which the browser may open the Gemini Live session with the credential (newSessionExpireTime). No default; never one minute by assumption (REQ-0086, ADR-0009).
required: true
example: '60'
valid: A decimal integer from 1 to 86400 and not greater than GEMINI_TOKEN_EXPIRY_SECONDS; missing, invalid, out of range or greater than the expiry puts token-issuer in unconfigured.
```

```yaml env_variable
name: GEMINI_TOKEN_EXPIRY_SECONDS
description: Seconds, from issuance, after which the credential expires for good (expireTime). No default (REQ-0086, ADR-0009).
required: true
example: '1800'
valid: A decimal integer from 1 to 86400, not smaller than GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS; missing, invalid or out of range puts token-issuer in unconfigured.
```

## lead-submitter

See [docs/design/lead-submitter.md](design/lead-submitter.md#units), unit
`submitter-config`.

```yaml env_variable
name: LEAD_WEBHOOK_URL
description: The Apps Script Web App URL lead-submitter delivers each validated brief to, the configured commercial receiver (REQ-0147, REQ-0196). Server only, never logged, never sent to the browser.
required: true
example: https://script.google.com/macros/s/example-deployment-id-not-real/exec
valid: An absolute https:// URL; missing, unparsable or not https puts lead-submitter in unconfigured (503 delivery_unavailable, webhook never called).
```

```yaml env_variable
name: LEAD_WEBHOOK_SECRET
description: The shared secret lead-submitter sends in the JSON body of every delivery, so the Apps Script receiver writes only rows that passed the server's validation and neutralization (ADR-0013). A secret, never logged, never sent to the browser; generate at least 32 random characters.
required: true
example: example-lead-webhook-secret-not-real
valid: Any non-blank string, the same value the receiver script checks; missing or blank puts lead-submitter in unconfigured.
```

## frontend

See [docs/design/frontend.md](design/frontend.md#telemetry), unit
`flow-telemetry`. A `VITE_` variable is read at build time and ends up in
the public bundle: it is never a secret.

```yaml env_variable
name: VITE_FARO_URL
description: The Grafana Faro collector URL the browser sends its allowlisted tbo events to. Public by design; Faro restricts it by allowed origins (configuration review).
required: false
example: https://faro-collector-prod-us-central-0.grafana.net/collect/example-app-key-not-real
valid: An https:// URL. Optional; when unset or invalid, Faro is never initialized, events are dropped and the journey works the same (REQ-0093, REQ-0168).
```

## Shared by the backend functions

```yaml env_variable
name: LOKI_PUSH_URL
description: The Grafana Cloud Loki push endpoint the backend functions send their structured events to.
required: false
example: https://logs-prod-000.grafana.net/loki/api/v1/push
valid: An https:// URL. Optional, all three Loki variables or none; when unset, partial or invalid, events go to standard output only and the function's mode does not change (REQ-0087, REQ-0198).
```

```yaml env_variable
name: LOKI_USER
description: The Grafana Cloud Loki instance user for Basic Auth.
required: false
example: '123456'
valid: A non-blank string. Optional, set together with LOKI_PUSH_URL and LOKI_TOKEN; otherwise the Loki push is skipped.
```

```yaml env_variable
name: LOKI_TOKEN
description: The Grafana Cloud access policy token with logs:write, the Basic Auth password for Loki. A secret, never logged.
required: false
example: example-loki-token-not-real
valid: A non-blank string. Optional, set together with LOKI_PUSH_URL and LOKI_USER; otherwise the Loki push is skipped.
```
