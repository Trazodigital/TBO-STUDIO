# Detailed design — lead-submitter

Stage 4 (SWE.3 BP1, BP2). Component
[lead-submitter](../architecture/architecture.md#lead-submitter): validates
the submitted brief on the server and delivers it once to the configured lead
webhook, answering 202 only after the integration confirms receipt. Depth:
**full** (several units that call each other, numeric inputs, every
requirement it meets is of criticality high).

Diagrams: structure [lead-submitter.architecture.json](lead-submitter.architecture.json)
([picture](lead-submitter.architecture.html)), interactions
[lead-submitter.sequence.json](lead-submitter.sequence.json)
([picture](lead-submitter.sequence.html)). Settings:
[configuration.md](../configuration.md). Decisions:
[ADR-0004](../decisions/0004-quota-abuse-and-spam-on-browser-facing-functions.md),
[ADR-0005](../decisions/0005-classification-of-webhook-2xx-answers.md),
[ADR-0006](../decisions/0006-upstream-lead-webhook-wait.md),
[ADR-0007](../decisions/0007-where-formula-injection-is-neutralized.md),
[ADR-0012](../decisions/0012-lead-request-body-limit.md),
[ADR-0013](../decisions/0013-shared-secret-in-the-webhook-body.md),
[ADR-0014](../decisions/0014-bound-of-the-lead-loki-push.md).

## Where the requirements land

| Requirement | Unit(s) |
|---|---|
| REQ-0069, REQ-0195, REQ-0200 invalid payload answered 4xx, webhook never called | lead-request-guard, lead-brief-schema, lead-handler |
| REQ-0127, REQ-0163 validation on the server precedes the commercial boundary | lead-handler, lead-brief-schema |
| REQ-0145 `email.trim()` against the agreed regex; personal domains accepted | lead-brief-schema |
| REQ-0071 only failures actually observed are logged | lead-webhook-client, lead-log-sink |
| REQ-0074, REQ-0146, REQ-0164 a 2xx, even empty, is receipt; a failure never gives 202 | receipt-classifier, lead-response |
| REQ-0079 the upstream wait ends within 10 s (8 s, ADR-0006), no remote cancellation claimed | lead-webhook-client |
| REQ-0080 a 5xx is an HTTP return, a lapsed wait is a local timeout | lead-webhook-client, receipt-classifier |
| REQ-0147, REQ-0196 delivery goes to the configured destination | submitter-config, lead-webhook-client |
| REQ-0204 no product-owned lead store; logs never stand in for it | lead-handler, lead-log-sink |
| REQ-0076, REQ-0178 no commercial data, personal data or secret in any event | lead-log-sink |
| REQ-0078 a Loki failure never changes or delays the answer | lead-log-sink, lead-handler |
| REQ-0133 backend events go to Loki, never replace the commercial record | lead-log-sink |

## Flow of one submission

The sequence diagram shows it; in words:

1. `lead-handler` creates a `correlation_id` (`crypto.randomUUID()`) and
   records `tbo.envio.start` in `lead-log-sink` (kept in memory, pushed after
   the response).
2. `lead-request-guard` accepts only a `POST` with `Content-Type:
   application/json` and a body of at most 32768 bytes that is valid UTF-8
   JSON; anything else is answered at once (405, 415, 413 or 400) and the
   webhook is never called.
3. `lead-brief-schema` checks the parsed body against the nine-field brief and
   gives back the trimmed brief, or the names of the invalid fields (400).
4. `submitter-config` gives the mode computed once at cold start: `ready` with
   the webhook URL and secret, or `unconfigured` (503, webhook never called).
5. `lead-webhook-client` makes exactly one delivery: it builds the body
   through `cell-text-neutralizer`, posts it, follows the Apps Script redirect
   over `https://` only, and asks `receipt-classifier` whether the
   answer is a receipt — all within 8000 ms.
6. `lead-response` maps the outcome to status, body and headers.
7. The handler returns the `Response`, records `tbo.envio.end` (202) or
   `tbo.envio.error` (every other status), and hands the push to
   `waitUntil`, so Loki can never delay or change the answer.

Validation runs before the configuration is read: an invalid brief is the
visitor's to correct (4xx) whatever the server's state, and a valid one meets
`unconfigured` as a server error (5xx) the visitor may retry. The mode never
changes after cold start: Loki and webhook failures are per request
(architecture, *No degraded mode*).

## Units

```yaml unit
id: lead-handler
derived_from: lead-submitter#lead-handler
name: Lead handler
responsibility: Runs one submission in order — guard, validation, configuration, delivery, response — and hands its log events to the sink after the response.
inputs:
  - {name: request, type: Request, range: not applicable, unit: not applicable}
outputs:
  - {name: response, type: Response, range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
calls: [lead-request-guard, lead-brief-schema, submitter-config, lead-webhook-client, lead-response, lead-log-sink]
```

The Web-standard fetch handler built in `src/api/lead.ts` and re-exported by
`api/lead.ts`; it receives every HTTP method, so the 405 is the product's
own. Any unexpected exception is caught and answered as `internal_error`
(500) with no detail, and logged as `tbo.envio.error`. It wires the real
adapters (`fetch` to the webhook, Loki push); tests wire doubles (*fake lead
webhook*, *in-memory log sink*). The composition root is code, not a network
hop. Nothing of the brief is kept after the response: no store, no cache, no
module-scope state (REQ-0204, architecture *concurrency*).

```yaml unit
id: lead-request-guard
derived_from: lead-submitter#lead-request-guard
name: Lead request guard
responsibility: Accepts only a JSON POST whose body fits the size limit and parses as UTF-8 JSON, reading no more of the body than the limit allows.
inputs:
  - {name: method, type: string, range: not applicable, unit: not applicable}
  - {name: content type, type: string | null, range: not applicable, unit: not applicable}
  - {name: declared body length, type: number | null, range: {min: 0, max: 32768}, unit: bytes}
  - {name: body, type: ReadableStream<Uint8Array> | null, range: not applicable, unit: not applicable}
outputs:
  - {name: verdict, type: "{kind: 'accepted', json: unknown} | {kind: 'method_not_allowed' | 'unsupported_media_type' | 'body_too_large' | 'malformed_body'}", range: not applicable, unit: not applicable}
  - {name: body bytes accepted, type: number, range: {min: 0, max: 32768}, unit: bytes}
```

Order of the checks:

1. method other than `POST` (including `OPTIONS`) → `method_not_allowed`;
2. a `Content-Type` whose media type, compared case-insensitively and without
   its parameters, is not `application/json` → `unsupported_media_type`. This
   is what keeps the same-origin mitigation of ADR-0004 real: a cross-site
   `<form>` or `text/plain` request needs no preflight, a JSON one does, and
   no CORS header is ever sent;
3. a `Content-Length` header present and above 32768 → `body_too_large`,
   without reading the body (ADR-0012); a value that is not a number counts as
   above;
4. the body itself, whatever the header says: read chunk by chunk, counting
   bytes; the moment the count passes 32768 → `body_too_large`, and the
   reader is cancelled at once, so at most one chunk past the limit is ever
   read and nothing past it is kept;
5. decoded with `TextDecoder('utf-8', {fatal: true})` and `JSON.parse` →
   `malformed_body` on either failure, or on an empty body.

D1 — assumed: a chunk is at most 65536 bytes (the usual Node stream chunk),
so the guard holds at most 32768 + 65536 bytes in memory before it refuses.

```yaml unit
id: lead-brief-schema
derived_from: lead-submitter#lead-brief-schema
name: Lead brief schema
responsibility: Checks the parsed body against the nine-field brief and returns the trimmed brief or the names of the fields that fail.
inputs:
  - {name: json, type: unknown, range: not applicable, unit: not applicable}
outputs:
  - {name: result, type: "{kind: 'valid', brief: LeadBrief} | {kind: 'invalid', fields: BriefField[]}", range: not applicable, unit: not applicable}
  - {name: invalid field count, type: int, range: {min: 0, max: 9}, unit: count}
```

A Zod 4.6.7 strict object (`z.strictObject`), so an unknown key is an invalid
payload and never crosses the boundary (REQ-0200). Every one of the nine keys
is required and is a string; `.trim()` runs before every check, and the
trimmed value is what is delivered:

| Field | Rule after trim | Empty |
|---|---|---|
| `name` | not empty | invalid (`Requerido`) |
| `phone` | any text | allowed |
| `company` | any text | allowed |
| `email` | matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, the agreed regex, never Zod's own `email()`; personal domains pass (REQ-0145) | invalid |
| `projectType` | one of `landing`, `ecommerce`, `webapp`, `redesign`, `automation`, `other` | allowed (*Prefiero no decir*) |
| `budget` | one of `lt10k`, `10to20k`, `20to30k`, `quote` | allowed |
| `timeline` | one of `urgent`, `1to3`, `3to6`, `flexible` | allowed |
| `industry` | one of `retail`, `health`, `education`, `realestate`, `tech`, `services`, `other` | allowed |
| `message` | any text, line breaks kept (REQ-0057) | allowed |

`fields` lists only names from that closed set of nine, never a value and
never Zod's message, so a 400 cannot echo the input (threat *lead-request* I).
A key that is not one of the nine is reported as the brief being invalid with
no name of its own, since its name is the client's text.

D2 — assumed: no length limit per field beyond the 32768-byte body
(ADR-0012); the requirements set none, and the body limit already keeps every
value under the 50000-character cell limit of Google Sheets. The frontend
limits each text field (ADR-0016) so that a valid brief stays under 27,500
bytes and never meets the 413; a client that ignores those limits still
meets it.

D3 — assumed: the nine names, the four catalogs and the regex come from
the frontend's `field-catalog` unit, module `src/frontend/field-catalog.ts`,
which this unit imports; the values above are the same ones, from wishes.md
(*Precisión del cliente para Correo*, *Preguntas de proyecto*). The
per-field length limits of that module are the frontend's and are not
enforced here (D2).

```yaml unit
id: submitter-config
derived_from: lead-submitter#submitter-config
name: Submitter configuration
responsibility: Reads and validates the settings once at cold start and decides the mode, ready or unconfigured.
inputs:
  - {name: environment, type: NodeJS.ProcessEnv, range: not applicable, unit: not applicable}
outputs:
  - {name: mode, type: "'ready' | 'unconfigured'", range: not applicable, unit: not applicable}
  - {name: webhook URL, type: URL, range: not applicable, unit: not applicable}
  - {name: webhook secret, type: string, range: not applicable, unit: not applicable}
  - {name: Loki push settings, type: "LokiSettings | null", range: not applicable, unit: not applicable}
```

Runs at module scope, once per instance; the result is read-only. The mode is
`unconfigured` when any of these fails:

- `LEAD_WEBHOOK_URL` parses with `new URL()` and its protocol is `https:`
  (threat *validated-delivery* S); a missing one is fail-closed, as the
  architecture requires;
- `LEAD_WEBHOOK_SECRET` is present and not blank (ADR-0013).

In `unconfigured` every valid brief gets 503 `delivery_unavailable` and the
webhook is never called. The reason is logged once at cold start by name of
the setting only, never its value.

The three Loki settings are read exactly as token-issuer's `issuer-config`
reads them: all or none, complete and valid → `LokiSettings`, otherwise
`null` and standard output only. A missing Loki never makes the mode
`unconfigured` (REQ-0078).

```yaml unit
id: lead-webhook-client
derived_from: lead-submitter#lead-webhook-client
name: Lead webhook client
responsibility: Delivers one neutralized brief to the webhook with one call bounded at 8000 ms including redirects and reports what it observed.
inputs:
  - {name: brief, type: LeadBrief, range: not applicable, unit: not applicable}
  - {name: webhook URL, type: URL, range: not applicable, unit: not applicable}
  - {name: webhook secret, type: string, range: not applicable, unit: not applicable}
outputs:
  - {name: outcome, type: "{kind: 'received'} | {kind: 'failed', upstream_status: number | null} | {kind: 'timeout'}", range: not applicable, unit: not applicable}
  - {name: upstream wait, type: number, range: {min: 0, max: 8000}, unit: ms}
  - {name: redirects followed, type: int, range: {min: 0, max: 3}, unit: count}
calls: [cell-text-neutralizer, receipt-classifier]
```

The request body is a JSON object with the nine fields, each value passed
through `cell-text-neutralizer`, plus `secret` (ADR-0013): the secret travels
in the body, never in the URL or a header, because `doPost(e)` reads no
header (architecture, *Apps Script*). `Content-Type: application/json`.

One `AbortSignal.timeout(8000)` covers the whole chain — the POST, every
redirect and the reading of the answer (ADR-0006). Redirects are followed by
hand (`redirect: 'manual'`), so none is ever followed to `http://`:

- a 301, 302 or 303 with a `Location` is followed with a `GET` without body,
  as Apps Script expects; a 307 or 308 repeats the `POST` with the same body;
- the `Location` is resolved against the current URL and must be
  `https:`; any other protocol, a missing `Location`, or a fourth redirect →
  `failed` with that 3xx status;
- the first answer that is not a redirect goes to
  `receipt-classifier`.

Outcome:

| What was observed | outcome |
|---|---|
| the classifier says `received` | `received` |
| the classifier says `failed` | `failed`, with the final HTTP status (REQ-0080: a 5xx is an HTTP return) |
| a network or TLS failure, no HTTP answer | `failed`, `upstream_status: null` |
| the 8000 ms signal fired | `timeout` — a local timeout, never read as an HTTP answer, and never a claim that the receiver stopped (REQ-0079, REQ-0080) |

One call, no retry (budget: 1 call per submission). The upstream body,
headers and error messages are never copied into the outcome, so neither the
URL nor the secret can travel in it (threat *validated-delivery* I).

D4 — assumed: at most 3 redirects; Apps Script answers with one 302 to
`script.googleusercontent.com`, so 3 leaves room without allowing a loop. The
host of the redirect is not pinned: the URL comes from configuration, and
pinning Google's echo host would break on a change of theirs.

```yaml unit
id: cell-text-neutralizer
derived_from: lead-submitter#cell-text-neutralizer
name: Cell text neutralizer
responsibility: Prefixes with an apostrophe every value a spreadsheet would read as a formula, changing nothing else.
inputs:
  - {name: value, type: string, range: not applicable, unit: not applicable}
outputs:
  - {name: cell text, type: string, range: not applicable, unit: not applicable}
```

A value whose first character is `=`, `+`, `-`, `@`, tab (0x09), CR (0x0D)
or LF (0x0A) becomes `'` + value; any other is returned unchanged (ADR-0007,
`validated-delivery` data). Never a refusal: a phone such as `+52 55…`
arrives as `'+52 55…`, and line breaks inside the message stay where they are
(REQ-0057). After the trim of `lead-brief-schema` a value cannot start with
tab, CR or LF, but the unit keeps the whole rule so it does not depend on its
caller.

```yaml unit
id: receipt-classifier
derived_from: lead-submitter#receipt-classifier
name: Webhook receipt classifier
responsibility: Decides from the webhook's final answer whether it confirms receipt of the lead.
inputs:
  - {name: status, type: int, range: not applicable, unit: not applicable}
  - {name: content type, type: string | null, range: not applicable, unit: not applicable}
  - {name: answer body, type: ReadableStream<Uint8Array> | null, range: not applicable, unit: not applicable}
outputs:
  - {name: verdict, type: "'received' | 'failed'", range: not applicable, unit: not applicable}
  - {name: answer bytes read, type: number, range: {min: 0, max: 16384}, unit: bytes}
```

In this order, each a separate case (ADR-0005):

| Final answer | verdict |
|---|---|
| status not 2xx | `failed` |
| 2xx with `Content-Type` `text/html` | `failed` — Apps Script's error or permission page |
| 2xx whose whole body, read within 16384 bytes, is a JSON error (D5) | `failed` |
| any other 2xx: empty, a JSON success, other JSON, text, or longer than 16384 bytes | `received` — REQ-0074, REQ-0146, REQ-0164: "HTTP 2xx, even without a body", with no further proof |

Only ADR-0005's two cases turn a 2xx into a failure; every other 2xx is the
receipt the requirements define, so a receiver that stores the lead and
answers `OK` is never reported as a failure the visitor would resend.

The status is a code, not a measure, hence *not applicable*.

D5 — assumed: a JSON error is a JSON object whose `ok` is `false` or that
has an `error` member; the receiver answers that shape for every error, and
`{"ok": true}` for success (ADR-0005 rests on the receiver always answering
JSON; the shape is verified by configuration review of the Apps Script).

D6 — assumed: the answer is read up to 16384 bytes and the rest is
cancelled; the receiver's JSON is a few bytes, so a longer 2xx that is not
`text/html` is not one of its errors and counts as received.

```yaml unit
id: lead-response
derived_from: lead-submitter#lead-response
name: Lead response
responsibility: Turns an outcome into the HTTP response, carrying only an acceptance or an error code, never the input or a setting.
inputs:
  - {name: outcome, type: "DeliveryOutcome | GuardVerdict | SchemaResult | 'unconfigured' | 'internal_error'", range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
outputs:
  - {name: response, type: Response, range: not applicable, unit: not applicable}
  - {name: status, type: "202 | 400 | 405 | 413 | 415 | 500 | 502 | 503 | 504", range: not applicable, unit: not applicable}
```

| Outcome | Status | Body | Extra header |
|---|---|---|---|
| `received` | 202 | `{"status": "accepted"}` | — |
| `method_not_allowed` | 405 | `{"error": "method_not_allowed"}` | `Allow: POST` |
| `unsupported_media_type` | 415 | `{"error": "unsupported_media_type"}` | — |
| `body_too_large` | 413 | `{"error": "body_too_large"}` | — |
| `malformed_body` | 400 | `{"error": "invalid_request"}` | — |
| `invalid` brief | 400 | `{"error": "invalid_brief", "fields": [<names>]}` | — |
| `unconfigured` | 503 | `{"error": "delivery_unavailable"}` | — |
| `failed` | 502 | `{"error": "delivery_failed"}` | — |
| `timeout` | 504 | `{"error": "delivery_timeout"}` | — |
| `internal_error` | 500 | `{"error": "internal_error"}` | — |

Every 4xx is the visitor's to correct and comes before any webhook call; every
5xx is a server or delivery failure the visitor may retry with the same brief
(envio INV-3, INV-6). The 202 claims receipt by the integration, not final
storage in the commercial destination (REQ-0196, envio INV-8).

Every response carries `Content-Type: application/json; charset=utf-8`,
`Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
`X-Correlation-Id: <correlation_id>`. Never in a response: a field value, the
webhook URL or secret, an upstream status or message, a stack trace, or
**`Access-Control-Allow-Origin`** with any value (ADR-0004).

```yaml unit
id: lead-log-sink
derived_from: lead-submitter#lead-log-sink
name: Lead log sink
responsibility: Writes the delivery events as allowlisted structured lines and pushes them to Loki after the response, bounded and fail-open.
inputs:
  - {name: event, type: "'tbo.envio.start' | 'tbo.envio.end' | 'tbo.envio.error'", range: not applicable, unit: not applicable}
  - {name: correlation_id, type: string, range: not applicable, unit: not applicable}
  - {name: outcome code, type: string, range: not applicable, unit: not applicable}
  - {name: upstream status, type: number | null, range: not applicable, unit: not applicable}
  - {name: elapsed, type: number, range: {min: 0, max: 12000}, unit: ms}
  - {name: time left before the function deadline, type: number, range: {min: 0, max: 12000}, unit: ms}
outputs:
  - {name: push wait, type: number, range: {min: 0, max: 2000}, unit: ms}
```

Every line has exactly these fields, built from a typed shape, never by
copying an object (REQ-0076, REQ-0178):

| Field | Value |
|---|---|
| `event` | `tbo.envio.start`, `tbo.envio.end` (status 202) or `tbo.envio.error` (any other status, in place of `.end`) |
| `requirement` | `REQ-0180`, literally as envio.md asks |
| `correlation_id` | the request's, the same as `X-Correlation-Id` |
| `component` | `lead-submitter` |
| `outcome` | absent on `.start`; `accepted` on `.end`; the response's error code on `.error` |
| `status` | the HTTP status, on `.end` and `.error` |
| `upstream_status` | on `delivery_failed` only, the webhook's HTTP status when one was observed (REQ-0071) |
| `elapsed_ms` | time from the request's start, on `.end` and `.error` |
| `level`, `time` | Pino's own |

Never in a line: any field of the brief or its names' values, the payload,
the webhook URL or secret, the Loki credential, any setting, request headers,
the client IP, the user agent, an upstream body or message. A rejection logs
only its error code, not which fields failed. A request that never reached
the function is never logged: there is nothing to observe (REQ-0071, envio
INV-5).

Delivery, as token-issuer's sink:

- each line is written to standard output by Pino 10.4.0 (Vercel runtime logs);
- when `submitter-config` gave `LokiSettings`, the lines of the request are
  sent in **one** push to `LOKI_PUSH_URL`, Basic Auth, stream labels
  `{service="tbo-capture", component="lead-submitter"}` only;
  `correlation_id` stays in the line, never a label;
- the push runs inside `waitUntil` (`@vercel/functions` 3.11.1) after the
  response is returned, bounded by `min(2000 ms, getDeadline() − now)`
  (ADR-0014); a time left of 0 skips the push;
- fail-open: a timeout, an error status or a network failure of Loki is
  swallowed, written to standard output by code only, never retried, and
  never reaches the response — a 202 stays a 202 (REQ-0078).

D7 — assumed: `elapsed` and the time left stay under 12000 ms because the
function's `maxDuration` is set to 12 s (8 s upstream + 2 s push + margin for
cold start and validation); set in the Vercel configuration at stage 6.

## Decisions and assumptions

| # | What | Status |
|---|---|---|
| ADR-0004 | WAF rate limit, same-origin, no CORS header | person, accepted (architecture) |
| ADR-0005 | A 2xx with `text/html` or a JSON error is a failure | person, accepted (architecture) |
| ADR-0006 | Upstream webhook wait 8 s including redirects, one call | person, accepted (architecture) |
| ADR-0007 | Formula neutralization in lead-submitter | person, accepted (architecture) |
| ADR-0012 | Request body limit 32768 bytes | person, accepted |
| ADR-0013 | Shared secret in the webhook body, required setting | person, accepted |
| ADR-0014 | Loki push bounded by min(2000 ms, `getDeadline()`) | person, accepted |
| D1 | The guard holds at most one chunk (≤ 65536 bytes) past the limit | assumed |
| D2 | No per-field length limit beyond the body limit; the frontend's limits (ADR-0016) keep a valid brief under it | assumed |
| D3 | Field catalog imported from `src/frontend/field-catalog.ts` (frontend `field-catalog`) | assumed |
| D4 | At most 3 redirects, `https:` only, host not pinned | assumed |
| D5 | A JSON error is an object with `ok: false` or an `error` member | assumed, configuration review |
| D6 | The webhook answer is read up to 16384 bytes; a longer 2xx is received | assumed |
| D7 | `maxDuration` 12 s | assumed |
| D8 | `correlation_id` is created by the server and returned in `X-Correlation-Id`; the strict schema refuses a client-sent one | assumed |
| D9 | Validation runs before the configuration is read, so an invalid brief gets 4xx even when `unconfigured` | assumed |
| D10 | `Content-Type: application/json` required (415), so cross-site simple requests cannot reach the webhook | assumed |
