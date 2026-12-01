# Detailed design — token-issuer

Stage 4 (SWE.3 BP1, BP2). Component
[token-issuer](../architecture/architecture.md#token-issuer): issues a
single-use Gemini Live credential to the browser while keeping the permanent
API key on the server. Depth: **full** (several units that call each other,
numeric inputs, every requirement it meets is of criticality high).

Diagrams: structure [token-issuer.architecture.json](token-issuer.architecture.json)
([picture](token-issuer.architecture.html)), interactions
[token-issuer.sequence.json](token-issuer.sequence.json)
([picture](token-issuer.sequence.html)). Settings:
[configuration.md](../configuration.md). Decisions:
[ADR-0008](../decisions/0008-upstream-gemini-token-wait.md),
[ADR-0009](../decisions/0009-credential-windows-from-required-settings.md),
[ADR-0010](../decisions/0010-provider-429-answered-as-provider-busy.md),
[ADR-0011](../decisions/0011-bound-of-the-loki-push.md).

## Where the requirements land

| Requirement | Unit(s) |
|---|---|
| REQ-0086 configured window, no one-minute default; a 429 is not blamed on a session count | issuer-config, gemini-token-source, token-response |
| REQ-0087 logging never blocks or changes the answer | token-log-sink, voice-token-handler |
| REQ-0124, REQ-0157 every request gets a fresh credential from the issuer | voice-token-handler, gemini-token-source |
| REQ-0133 backend events go to Loki, never replace the commercial record | token-log-sink |
| REQ-0150 `uses: 1`; a rejection answers an error without the key | gemini-token-source, token-response |
| REQ-0161, REQ-0199 only the ephemeral credential or an error reaches the browser | token-response |
| REQ-0181 no personal data or secret in any event | token-log-sink |
| REQ-0193 issuance goes through gemini-token-source | gemini-token-source |
| REQ-0198 issuance events routed to the structured log sink | token-log-sink |
| REQ-0201 the port is wired to the configured adapter, no extra network hop | voice-token-handler (composition root `src.api.voice-token`) |

## Flow of one request

The sequence diagram shows it; in words:

1. `voice-token-handler` creates a `correlation_id` (`crypto.randomUUID()`)
   and records `tbo.voz_inicio.start` in `token-log-sink` (kept in memory,
   pushed after the response).
2. `token-request-guard` accepts only `POST` with an empty body; anything
   else is answered at once (405 or 413) and Gemini is never called.
3. `issuer-config` gives the mode computed once at cold start: `ready` with the
   key and the two windows, or `unconfigured` (503, Gemini never called).
4. `gemini-token-source` makes exactly one `authTokens.create` call, with the
   constraints of `voice-session-constraints`, bounded at 5000 ms.
5. `token-response` maps the outcome to status, body and headers.
6. The handler returns the `Response`, records `tbo.voz_inicio.end` (200) or
   `tbo.voz_inicio.error` (every other status), and hands the push to
   `waitUntil`, so Loki can never delay or change the answer.

The mode never changes after cold start: Loki and Gemini failures are per
request (architecture, *No degraded mode*).

## Units

```yaml unit
id: voice-token-handler
derived_from: token-issuer#voice-token-handler
name: Voice token handler
responsibility: Runs one credential request in order — guard, configuration, issuance, response — and hands its log events to the sink after the response.
inputs:
  - {name: request, type: Request, range: not applicable, unit: not applicable}
outputs:
  - {name: response, type: Response, range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
calls: [token-request-guard, issuer-config, gemini-token-source, token-response, token-log-sink]
```

The Web-standard fetch handler built in `src/api/voice-token.ts` and
re-exported by `api/voice-token.ts`; it receives every HTTP method, so the
405 is the product's own. Any unexpected exception is caught and answered as
`internal_error` (500) with no detail, and logged as `tbo.voz_inicio.error`.
It wires the real adapters (Gemini client, Loki push); tests wire doubles
(*fake Gemini token source*, *in-memory log sink*). The composition root is
code, not a network hop (REQ-0201).

```yaml unit
id: token-request-guard
derived_from: token-issuer#token-request-guard
name: Token request guard
responsibility: Accepts only a POST with an empty body, checking both the Content-Length header and the body actually received.
inputs:
  - {name: method, type: string, range: not applicable, unit: not applicable}
  - {name: declared body length, type: number | null, range: {min: 0, max: 0}, unit: bytes}
  - {name: body, type: ReadableStream<Uint8Array> | null, range: not applicable, unit: not applicable}
outputs:
  - {name: verdict, type: "'accepted' | 'method_not_allowed' | 'body_not_allowed'", range: not applicable, unit: not applicable}
  - {name: body bytes read, type: number, range: {min: 0, max: 65536}, unit: bytes}
```

Order of the checks:

1. method other than `POST` (including `OPTIONS`) → `method_not_allowed`;
2. a `Content-Length` header that is present and not exactly `0` → `body_not_allowed`,
   without reading the body; a value that is not a number counts as not `0`;
3. the body itself, whatever the header says (it may be absent, or the body
   sent `chunked`): when `request.body` is not `null`, the guard reads
   **only the first chunk** from its reader; a chunk of one byte or more →
   `body_not_allowed`, and the reader is cancelled at once, so no more than one
   chunk is ever read. A stream that ends with no bytes → `accepted`.

D1 — assumed: `body bytes read` is at most one chunk, assumed ≤ 65536 bytes
(the usual Node stream chunk); it is never accumulated. The `Content-Type`
and the query string are ignored: there is nothing to read in either.

```yaml unit
id: issuer-config
derived_from: token-issuer#issuer-config
name: Issuer configuration
responsibility: Reads and validates the settings once at cold start and decides the mode, ready or unconfigured.
inputs:
  - {name: environment, type: NodeJS.ProcessEnv, range: not applicable, unit: not applicable}
outputs:
  - {name: mode, type: "'ready' | 'unconfigured'", range: not applicable, unit: not applicable}
  - {name: Gemini API key, type: string, range: not applicable, unit: not applicable}
  - {name: session start window, type: int, range: {min: 1, max: 86400}, unit: s}
  - {name: token expiry, type: int, range: {min: 1, max: 86400}, unit: s}
  - {name: Loki push settings, type: "LokiSettings | null", range: not applicable, unit: not applicable}
```

Runs at module scope, once per instance; the result is read-only. The mode is
`unconfigured` when any of these fails:

- `GEMINI_API_KEY` is present and not blank;
- `GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS` and `GEMINI_TOKEN_EXPIRY_SECONDS`
  are both present, integers in decimal, each in 1..86400 — **no default**,
  never one minute (REQ-0086, ADR-0009);
- **invariant: session start window ≤ token expiry.** A window to open the
  session that outlives the credential itself is a configuration error, so
  the mode is `unconfigured`, never silently clamped.

In `unconfigured` every request gets 503 `voice_unavailable` and Gemini is
never called. The reason is logged once at cold start by name of the setting
only, never its value.

The three Loki settings are optional, all or none (see *Settings*): complete
and valid → `LokiSettings`; absent, partial or invalid → `null`, and events
are written to standard output only. A missing Loki never makes the mode
`unconfigured`: that would turn a logging failure into an authorization error,
which REQ-0087 and REQ-0198 forbid.

D2 — assumed: 86400 s (one day) is a product-side sanity bound for both
windows, not a provider fact; Gemini decides its own maximum, and a value it
refuses comes back as `failed` (502), never as a crash.

```yaml unit
id: voice-session-constraints
derived_from: token-issuer#voice-session-constraints
name: Voice session constraints
responsibility: Builds the fixed liveConnectConstraints that lock every credential to one model, modality, base instruction and tool.
inputs: []
outputs:
  - {name: live connect constraints, type: LiveConnectConstraints, range: not applicable, unit: not applicable}
```

Fixed values, not settings (they never change per environment): model
`gemini-3.8-live`, `responseModalities: [AUDIO]`, the base system
instruction, and the `llenar_campo` function declaration as the only tool. A
leaked credential cannot open a session with another model or prompt
(threat *token-request* E, *token-source* E).

D3 — assumed, partly open: the `llenar_campo` declaration (`campo`, an
enum of the nine field keys, and `valor`, a string) comes from the
frontend's `field-catalog` unit, module `src/frontend/field-catalog.ts`, which
this unit imports and carries unchanged; the frontend validates every call
against the same catalog (frontend D1). The wording of the base system
instruction is still open (frontend D16). ⚠

```yaml unit
id: gemini-token-source
derived_from: token-issuer#gemini-token-source
name: Gemini token source
responsibility: Requests one single-use ephemeral token from Gemini with one call bounded at 5000 ms and classifies the outcome without exposing the key.
inputs:
  - {name: session start window, type: int, range: {min: 1, max: 86400}, unit: s}
  - {name: token expiry, type: int, range: {min: 1, max: 86400}, unit: s}
outputs:
  - {name: outcome, type: "{kind: 'issued', token: string} | {kind: 'busy' | 'timeout' | 'failed'}", range: not applicable, unit: not applicable}
  - {name: upstream wait, type: number, range: {min: 0, max: 5000}, unit: ms}
calls: [voice-session-constraints]
```

The `GoogleGenAI` client is created once at module scope with the key and
`httpOptions: {apiVersion: 'v1beta', timeout: 5000}` (ADR-0002, ADR-0008);
it is never passed outside this unit. Per request, one
`client.authTokens.create({config})` with:

- `uses: 1` (REQ-0150);
- `expireTime` = now + token expiry, `newSessionExpireTime` = now + session
  start window, both ISO 8601 (REQ-0086);
- `liveConnectConstraints` from `voice-session-constraints`.

Classification, each a separate case so none is guessed (REQ-0086):

| Upstream result | outcome |
|---|---|
| a token whose `name` is a non-blank string | `issued` |
| HTTP 429 | `busy` — no cause is assumed, not a session count |
| aborted at 5000 ms | `timeout` |
| any other error, or a 2xx without `name` | `failed` |

One call, no retry: the SDK retries nothing by default (checked in the
previous session against 3.2.0) and no retry option is set; the SDK's timeout
is per attempt, so with one attempt it is the whole wait. The SDK's error
message is never copied into the outcome, so the key can never travel in it.

D4 — to verify in integration (architecture *Open items*): that 3.2.0 sends
`POST /v1beta/auth_tokens` with this config against the real server, and that
the token it returns works on a v1beta Live session. If v1alpha is required,
a record superseding ADR-0002. Also to verify there: that the SDK reports
its 5000 ms timeout as an `AbortError`, the only error gemini-token-source
classifies as `timeout`.

```yaml unit
id: token-response
derived_from: token-issuer#token-response
name: Token response
responsibility: Turns an outcome into the HTTP response, carrying only the ephemeral credential or an error code, never the key.
inputs:
  - {name: outcome, type: "IssuanceOutcome | GuardVerdict | 'unconfigured' | 'internal_error'", range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
outputs:
  - {name: response, type: Response, range: not applicable, unit: not applicable}
  - {name: status, type: "200 | 405 | 413 | 500 | 502 | 503 | 504", range: not applicable, unit: not applicable}
```

| Outcome | Status | Body | Extra header |
|---|---|---|---|
| `issued` | 200 | `{"token": "<name>"}` | — |
| `method_not_allowed` | 405 | `{"error": "method_not_allowed"}` | `Allow: POST` |
| `body_not_allowed` | 413 | `{"error": "body_not_allowed"}` | — |
| `unconfigured` | 503 | `{"error": "voice_unavailable"}` | — |
| `busy` (Gemini 429) | 503 | `{"error": "provider_busy"}` | — (ADR-0010) |
| `timeout` | 504 | `{"error": "provider_timeout"}` | — |
| `failed` | 502 | `{"error": "provider_error"}` | — |
| `internal_error` | 500 | `{"error": "internal_error"}` | — |

Every response carries `Content-Type: application/json; charset=utf-8`,
`Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
`X-Correlation-Id: <correlation_id>`. The status is a code from a closed
set, not a measure, hence *not applicable*.

What is never in a response (REQ-0161, REQ-0199):

- the API key, any setting, an upstream message or a stack trace — the body
  holds exactly one of the two shapes above;
- **`Access-Control-Allow-Origin`, with `*` or any other value** — no CORS
  header is sent at all, so the same-origin policy keeps other sites from
  calling the function from a visitor's browser (ADR-0004). Abuse from
  non-browser clients is the WAF rate limit's job, not this unit's.

```yaml unit
id: token-log-sink
derived_from: token-issuer#token-log-sink
name: Token log sink
responsibility: Writes the issuance events as allowlisted structured lines and pushes them to Loki after the response, bounded and fail-open.
inputs:
  - {name: event, type: "'tbo.voz_inicio.start' | 'tbo.voz_inicio.end' | 'tbo.voz_inicio.error'", range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
  - {name: outcome code, type: string, range: not applicable, unit: not applicable}
  - {name: elapsed, type: number, range: {min: 0, max: 10000}, unit: ms}
  - {name: time left before the function deadline, type: number, range: {min: 0, max: 10000}, unit: ms}
outputs:
  - {name: push wait, type: number, range: {min: 0, max: 2000}, unit: ms}
```

Every line has exactly these fields, built from a typed shape, never by
copying an object (REQ-0181):

| Field | Value |
|---|---|
| `event` | `tbo.voz_inicio.start`, `tbo.voz_inicio.end` (status 200) or `tbo.voz_inicio.error` (any other status, in place of `.end`) |
| `requirement` | `REQ-0183`, literally as voz-inicio.md asks |
| `correlation_id` | the request's, the same as `X-Correlation-Id` |
| `component` | `token-issuer` |
| `outcome` | absent on `.start`; the response's error code on `.error`, `issued` on `.end` |
| `status` | the HTTP status, on `.end` and `.error` |
| `elapsed_ms` | time from the request's start, on `.end` and `.error` |
| `level`, `time` | Pino's own |

Never in a line: the token, the API key, the Loki credential, any setting,
request headers, the client IP, the user agent, a body, an upstream message.

Delivery:

- each line is written to standard output by Pino 10.4.0 (Vercel runtime logs);
- when `issuer-config` gave `LokiSettings`, the lines of the request are sent
  in **one** push to `LOKI_PUSH_URL`, Basic Auth, stream labels
  `{service="tbo-capture", component="token-issuer"}` only; `correlation_id`
  stays in the line, never a label;
- the push runs inside `waitUntil` (`@vercel/functions` 3.11.1) after the
  response is returned, bounded by `min(2000 ms, getDeadline() − now)`
  (ADR-0011); a time left of 0 skips the push;
- fail-open: a timeout, an error status or a network failure of Loki is
  swallowed, written to standard output by code only, never retried, and
  never reaches the response (REQ-0087, REQ-0198).

D5 — assumed: `elapsed` and the time left stay under 10000 ms because the
function's `maxDuration` is set to 10 s (5 s upstream + 2 s push + margin for
cold start); set in the Vercel configuration at stage 6.

## Decisions and assumptions

| # | What | Status |
|---|---|---|
| ADR-0008 | Upstream Gemini wait 5000 ms, one call | person, accepted |
| ADR-0009 | Both credential windows required settings, no default; start window ≤ expiry | person, accepted |
| ADR-0010 | Gemini 429 answered as 503 `provider_busy` | person, accepted |
| ADR-0011 | Loki push bounded by min(2000 ms, `getDeadline()`) | person, accepted |
| D1 | The guard reads at most one chunk (≤ 65536 bytes) | assumed |
| D2 | 86400 s sanity bound for both windows | assumed |
| D3 | `llenar_campo` from `src/frontend/field-catalog.ts`; the instruction's wording open (frontend D16) | open ⚠ |
| D4 | v1beta `authTokens.create` behaviour on the real server | to verify in integration |
| D5 | `maxDuration` 10 s | assumed |
| D6 | `correlation_id` is created by the server and returned in `X-Correlation-Id`; a client-sent one is never accepted, since the body must be empty | assumed |
