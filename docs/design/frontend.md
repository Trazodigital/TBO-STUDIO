# Detailed design — frontend

Stage 4 (SWE.3 BP1, BP2). Component
[frontend](../architecture/architecture.md#frontend): guides the visitor
through capture by form or voice, review of the brief and submission, holding
the brief in local memory and sending it to `/api/lead` only after the
visitor's explicit confirmation. It runs `untrusted` in the visitor's
browser. Depth: **full** (units that call each other, numeric inputs, almost
every requirement it meets is of criticality high).

Diagrams: structure [frontend.architecture.json](frontend.architecture.json)
([picture](frontend.architecture.html)), interactions
[frontend.sequence.json](frontend.sequence.json)
([picture](frontend.sequence.html)). Settings:
[configuration.md](../configuration.md#frontend). Decisions:
[ADR-0001](../decisions/0001-personal-framework-test-stack.md),
[ADR-0002](../decisions/0002-provider-contract-version-granularity.md),
[ADR-0004](../decisions/0004-quota-abuse-and-spam-on-browser-facing-functions.md),
[ADR-0012](../decisions/0012-lead-request-body-limit.md),
[ADR-0015](../decisions/0015-voice-start-wait.md),
[ADR-0016](../decisions/0016-text-field-length-limits.md),
[ADR-0017](../decisions/0017-faro-event-metadata.md).

Stack: TypeScript 5.9.3, React 18.3.1 with Vite 7.3.8 and Tailwind 3.4.19,
thinking-orbs 0.3.1 for the orb (`listening`, `solving`), lucide-react
icons, @google/genai 3.2.0 for the Live session, @grafana/faro-web-sdk 2.14.0.
Composition root `src/main.tsx` (architecture `src.main`). Every value is
rendered as React text, never through `dangerouslySetInnerHTML` (threat
*capture* T and E).

## Where the requirements land

| Requirement | Unit(s) |
|---|---|
| REQ-0030, REQ-0191, REQ-0031, REQ-0032, REQ-0033, REQ-0034, REQ-0035, REQ-0036, REQ-0134, REQ-0135, REQ-0206 contact step | capture-form, journey-reducer, field-validator |
| REQ-0037, REQ-0038, REQ-0039, REQ-0040, REQ-0041, REQ-0042, REQ-0043, REQ-0044, REQ-0045, REQ-0136, REQ-0137 email step | capture-form, journey-reducer, field-validator |
| REQ-0046, REQ-0047, REQ-0048, REQ-0049, REQ-0050, REQ-0051, REQ-0052, REQ-0053, REQ-0055, REQ-0056, REQ-0138, REQ-0139 project questions | capture-form, glass-select, journey-reducer, field-catalog, field-validator |
| REQ-0054 an off-catalog voice update changes nothing | voice-proposal-resolver, voice-session |
| REQ-0057, REQ-0058, REQ-0059, REQ-0060, REQ-0061, REQ-0062, REQ-0063, REQ-0065, REQ-0140, REQ-0141 message, brief and correction | capture-form, correction-form, brief-review, journey-reducer |
| REQ-0066, REQ-0126, REQ-0142, REQ-0207 review closes voice before the brief | capture-app, voice-session, journey-reducer |
| REQ-0064, REQ-0067, REQ-0068, REQ-0070, REQ-0072, REQ-0075, REQ-0077, REQ-0082, REQ-0130, REQ-0143 one submission attempt at a time | capture-app, journey-reducer, brief-review |
| REQ-0073, REQ-0128, REQ-0129, REQ-0144, REQ-0165, REQ-0194, REQ-0203 the 10 s wait, 202 as acceptance, no persistence claim | lead-client, brief-review |
| REQ-0081 a local submission failure is reported without the backend | capture-app, flow-telemetry |
| REQ-0083, REQ-0084, REQ-0085, REQ-0192, REQ-0091, REQ-0092, REQ-0094, REQ-0117, REQ-0148 voice start: lock, permission, then credential | voice-session, audio-io, journey-reducer |
| REQ-0086 a 429 is never blamed on a session count | voice-session, voice-control |
| REQ-0088, REQ-0118, REQ-0151 one direct WSS attempt with a fresh credential | voice-session, live-channel |
| REQ-0089, REQ-0090, REQ-0149 voice is active only with a configured session | voice-session, live-channel, voice-control |
| REQ-0095, REQ-0096, REQ-0202, REQ-0097, REQ-0099, REQ-0105, REQ-0106, REQ-0153, REQ-0162 one resolution per `llenar_campo` call | voice-proposal-resolver, voice-session, journey-reducer |
| REQ-0098, REQ-0101, REQ-0152 a manual edit is replaced only with confirmation | voice-proposal-resolver, voice-control, journey-reducer |
| REQ-0100, REQ-0107, REQ-0110, REQ-0115 nothing from a closed session has effect | voice-session, journey-reducer |
| REQ-0108 a voice-applied option advances like a selection | journey-reducer |
| REQ-0132, REQ-0154 the resolution goes back on the same channel with the call's id | voice-session, live-channel |
| REQ-0102, REQ-0103, REQ-0109, REQ-0111, REQ-0112, REQ-0113, REQ-0156 close releases everything, no reconnection | voice-session, audio-io, live-channel |
| REQ-0116, REQ-0120, REQ-0155 voice stays closed after review and is never needed | journey-reducer, voice-control |
| REQ-0119, REQ-0158 a new session gets the captured context, telemetry never does | voice-session, live-channel |
| REQ-0121, REQ-0122, REQ-0123, REQ-0125, REQ-0131, REQ-0159, REQ-0160, REQ-0205 one journey, one brief, manual path complete | capture-app, journey-reducer |
| REQ-0133, REQ-0166, REQ-0169, REQ-0172, REQ-0175, REQ-0180, REQ-0183, REQ-0185, REQ-0187, REQ-0188, REQ-0197 the 27 Faro events | capture-app, flow-telemetry |
| REQ-0167, REQ-0170, REQ-0173, REQ-0176, REQ-0179, REQ-0182, REQ-0184, REQ-0186, REQ-0189 no personal data in any event | capture-app, flow-telemetry |
| REQ-0093, REQ-0104, REQ-0114, REQ-0168, REQ-0171, REQ-0174, REQ-0177, REQ-0190 a failing sink changes and delays nothing | capture-app, flow-telemetry |

## Modes and state

One store holds the journey state; `journey-reducer` is the only code that
changes it, so every rule on modes and fields is tested as a pure function.
The modes are the architecture's:

| From | Event | To | Requirements |
|---|---|---|---|
| — | page load | `capture`, step `contact`, orb `solving` | REQ-0030, REQ-0131 |
| `capture` | mic pressed | `voice-starting` (this mode is the start lock) | REQ-0083, REQ-0148 |
| `voice-starting` | session configured and context sent | `voice-active` | REQ-0089, REQ-0149 |
| `voice-starting`, `voice-active` | mic off, a start failure, start bound lapsed, a channel error or a close nobody asked for, GoAway | `capture`, data kept, conflict cancelled, recoverable error unless the visitor closed it | REQ-0091, REQ-0092, REQ-0102, REQ-0112, REQ-0151 |
| `capture`, `voice-starting`, `voice-active` | review requested with valid required fields | `review`, after voice is closed | REQ-0058, REQ-0061, REQ-0207 |
| `review` | correction requested | `capture`, step `correction`, voice closed | REQ-0060, REQ-0116, REQ-0140 |
| `review` | "ENVIAR SOLICITUD" | `submitting`, new attempt id | REQ-0064, REQ-0067 |
| `submitting` | outcome of the current attempt: 202 | `accepted` (terminal, no reset) | REQ-0068, REQ-0075 |
| `submitting` | outcome of the current attempt: anything else | `review`, brief kept, result shown | REQ-0070, REQ-0072, REQ-0144 |

Inside `capture`, the step is `contact` → `email` → `question` (index 0..3:
`projectType`, `budget`, `timeline`, `industry`) → `message`, or
`correction` after a return from the brief. Voice may run in every step.
Events of a superseded submission attempt or of a closed voice session never
change the state: each carries the attempt id or session generation it
belongs to, and the reducer drops it unless that is the current one
(REQ-0077, REQ-0100, REQ-0115).

## Flow of one journey

The sequence diagram shows it; in words:

1. `capture-app` reads the field definitions from `field-catalog` and
   renders `capture-form` on step `contact` with them; each visitor input is
   dispatched to `journey-reducer`, which validates through
   `field-validator` (and so `field-catalog`) and moves the step.
2. Mic pressed: the reducer enters `voice-starting`; `voice-session` asks
   `audio-io` for the microphone with the visitor's permission, then
   `/api/voice-token` for one credential, then `live-channel` for one
   connection, and once Gemini confirms the setup sends the captured
   context; only then `voice-active`.
3. Gemini calls `llenar_campo`: `voice-session` asks
   `voice-proposal-resolver`, which validates through `field-validator`, and
   answers `ok`, `rejected` or `error` on the same channel with the call's
   id. A conflict with a manual edit waits for the visitor's answer in
   `voice-control`. Gemini's audio goes to `audio-io`.
4. Review requested: `capture-app` closes the session through
   `voice-session` first, then dispatches the review; `brief-review` renders
   the nine rows. A correction goes back to `correction-form`.
5. "ENVIAR SOLICITUD": the reducer sets the pending attempt, `lead-client`
   makes one POST bounded at 9.5 s, inside the 10 s ceiling, and the outcome of that attempt only is
   dispatched.
6. At each flow boundary `capture-app` records `start`, `end` or `error`
   in `flow-telemetry`, which hands an allowlisted event to Faro without
   waiting for it.

## Units

The sequence diagram labels its participants with short names: `app`
capture-app, `form` capture-form, `select` glass-select, `correction`
correction-form, `brief` brief-review, `voice-ui` voice-control, `catalog`
field-catalog, `reducer` journey-reducer, `validator` field-validator,
`resolver` voice-proposal-resolver, `session` voice-session, `live`
live-channel, `lead` lead-client, `telemetry` flow-telemetry; every
participant's id is its unit's id.

### Shared field definitions

```yaml unit
id: field-catalog
derived_from: frontend#field-catalog
name: Field catalog
responsibility: Defines the nine brief fields once — order, kind, required, length limits, the four code catalogs with their Spanish labels, the email pattern and the llenar_campo declaration — for every component to import.
inputs: []
outputs:
  - {name: fields, type: "readonly FieldDefinition[]", range: not applicable, unit: not applicable}
  - {name: field count, type: int, range: {min: 9, max: 9}, unit: count}
  - {name: catalog size, type: int, range: {min: 4, max: 7}, unit: count}
  - {name: text length limit, type: int, range: {min: 40, max: 4000}, unit: UTF-16 code units}
  - {name: llenar_campo declaration, type: FunctionDeclaration, range: not applicable, unit: not applicable}
```

The module is `src/frontend/field-catalog.ts` (a unit's file lies in its
component's folder), plain data and no imports from
React or the browser, so token-issuer (declaration, base instruction) and
lead-submitter (schema) import the same one. This settles token-issuer D3
and lead-submitter D3 for the catalog and the tool; the instruction's
wording stays open (D16).

| Field | Kind | Required | Limit (ADR-0016) | Values |
|---|---|---|---|---|
| `name` | text | yes | 120 | any text, not empty after `trim()` |
| `phone` | text | no | 40 | any text |
| `company` | text | no | 120 | any text |
| `email` | email | yes | 254 | `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` after `trim()`, case kept |
| `projectType` | catalog | no | — | `landing` Landing Page · `ecommerce` E-commerce · `webapp` Aplicación Web · `redesign` Rediseño / Migración · `automation` Automatización con IA · `other` Otro |
| `budget` | catalog | no | — | `lt10k` Menos de $10,000 MXN · `10to20k` $10,000 – $20,000 MXN · `20to30k` $20,000 – $30,000 MXN · `quote` Prefiero cotizar |
| `timeline` | catalog | no | — | `urgent` Urgente (menos de 1 mes) · `1to3` 1 – 3 meses · `3to6` 3 – 6 meses · `flexible` Sin fecha definida |
| `industry` | catalog | no | — | `retail` Retail / E-commerce · `health` Salud · `education` Educación · `realestate` Bienes Raíces · `tech` Tecnología / SaaS · `services` Servicios Profesionales · `other` Otro |
| `message` | multiline | no | 4000 | any text, line breaks kept |

`""` is the value of a skipped or empty optional field (REQ-0050). The
limits keep the largest possible body under 27,500 bytes (4,534 code units
at most 6 bytes each once JSON-escaped, 27,204 bytes, plus about 200 bytes of
keys, quotes and codes), under the
32,768-byte limit of ADR-0012, so a valid brief is never answered 413
(ADR-0016; closes lead-submitter D2).

D1 — assumed: `llenar_campo` takes two required string parameters,
`campo` (an enum of the nine field keys) and `valor` (the value; for a
catalog field one of its codes, listed in the parameter description). The
declaration is built from `fields`, so the tool can never name a field the
catalog does not have. Gemini's enum is a hint, not a guarantee: every call
is still validated (REQ-0099).

```yaml unit
id: field-validator
derived_from: frontend#field-validator
name: Field validator
responsibility: Normalizes a value for one field with trim() and says whether it is valid, and if not why, by the catalog's rules.
inputs:
  - {name: field key, type: string, range: not applicable, unit: not applicable}
  - {name: raw value, type: string, range: not applicable, unit: not applicable}
outputs:
  - {name: verdict, type: "{valid: true, value: string} | {valid: false, reason: 'unknown_field' | 'required' | 'invalid_email' | 'off_catalog' | 'too_long'}", range: not applicable, unit: not applicable}
calls: [field-catalog]
```

Rules, in order: an unknown key → `unknown_field`; `trim()` for every text
field (REQ-0032, REQ-0041, REQ-0058); a required field empty →
`required` before any format check (REQ-0038); `email` against the pattern,
never HTML5 validation (REQ-0039); a catalog value is an exact code or `""`,
never mapped to a near option (REQ-0052, REQ-0106); longer than the limit →
`too_long`. The same function serves typed values, voice values and the
review check, so the rules cannot drift (REQ-0121).

### State

```yaml unit
id: journey-reducer
derived_from: frontend#journey-reducer
name: Journey reducer
responsibility: Computes the next journey state — mode, capture step, the nine values, field errors, manual edits, pending conflict and current attempt — from the current one and one event.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: event, type: JourneyEvent, range: not applicable, unit: not applicable}
outputs:
  - {name: next state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: active question index, type: int, range: {min: 0, max: 3}, unit: count}
  - {name: voice session generation, type: int, range: {min: 0, max: 9007199254740991}, unit: count}
  - {name: submission attempt number, type: int, range: {min: 0, max: 9007199254740991}, unit: count}
calls: [field-validator]
```

Rules that are not plain transitions:

- **Continuar** on `contact` saves the three trimmed values and moves on
  only when `name` is valid, else sets "Requerido" (REQ-0031, REQ-0032,
  REQ-0034, REQ-0135). On `email` it resolves exactly one branch:
  "Requerido", "Email inválido" or the move to the first question
  (REQ-0038, REQ-0039, REQ-0042, REQ-0136). Enter in a contact or email
  input is Continuar of that step only (REQ-0035).
- **Typing** in a field updates its value, clears that field's error and
  marks it as manually edited; it never moves the step and never opens
  review (REQ-0033, REQ-0040, REQ-0062, REQ-0206).
- **A selection** on the active question stores the code and moves to the
  next question; **a skip** stores `""` (REQ-0048, REQ-0050, REQ-0053).
  Opening or closing the list is not an event of the reducer (REQ-0051).
- **Review requested** (Continuar on `message`, or the review button of
  `correction`) saves `message.trim()` and checks `name` and `email` again
  through the validator; on failure it stays in capture with the errors
  shown, on success the mode is `review` (REQ-0058, REQ-0061, REQ-0063). If
  voice was in `voice-starting` or `voice-active`, the event is accepted
  only after `capture-app` has closed it (REQ-0207).
- **Voice value applied** (from `voice-proposal-resolver`, below) stores the
  normalized value and clears that field's error, without moving a contact
  or email step (REQ-0036, REQ-0105); on the active question it moves on as
  a selection does (REQ-0108).
- **Voice closed** with generation *g* clears a pending conflict of *g*,
  keeping the manual value (REQ-0092, REQ-0107, REQ-0110), and returns to
  `capture`. Any voice event of a generation other than the current, or
  arriving in `review`, `submitting` or `accepted`, is dropped without
  change or queue (REQ-0066, REQ-0100, REQ-0115).
- **Submit confirmed** from `review` with no pending attempt increments
  the attempt number and enters `submitting`; a second press while
  `submitting` is ignored (REQ-0067, REQ-0082). **Submission resolved** for
  any attempt but the current one is dropped (REQ-0077).
- After a rejection (`rejected`), `review` shows the notice and only the
  correction path; the send button returns after a new review (REQ-0070).
  After a technical failure (`failed`, `timeout`, `network`), the same brief
  may be sent again as a new attempt (REQ-0072, REQ-0143).

D2 — assumed: a question already answered by voice before the flow reaches
it is skipped over when advancing, with its compact row stacked; a voice
value for a step already passed updates that value and its compact row. ⚠
(what the visitor sees when voice answers ahead of the form is not set by
any requirement).

D3 — assumed: a field counts as manually edited from the visitor's first
input, selection or skip on it until the visitor accepts a voice
replacement for it; a voice value equal to the current one is applied as
`ok` with no conflict.

D4 — assumed: the brief lives only in the store in memory; a reload starts
an empty journey. Nothing is written to `localStorage`, `sessionStorage`
or cookies (architecture: local memory, no commercial storage).

D5 — assumed: in `correction` every field is editable at once; a catalog
choice there does not move any step, and the review button runs the same
check as Continuar on `message` (REQ-0060, REQ-0140, Q5).

### Voice proposals

```yaml unit
id: voice-proposal-resolver
derived_from: frontend#voice-proposal-resolver
name: Voice proposal resolver
responsibility: Decides for one llenar_campo call, against the current state, whether to apply it, ask the visitor first, or answer error.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: call, type: "{id: string, campo: unknown, valor: unknown}", range: not applicable, unit: not applicable}
outputs:
  - {name: decision, type: "{kind: 'apply', field: FieldKey, value: string} | {kind: 'confirm', field: FieldKey, value: string} | {kind: 'error', reason: 'unknown_field' | 'invalid_value'}", range: not applicable, unit: not applicable}
calls: [field-validator]
```

`campo` and `valor` must be strings, the field known and the value valid
for it, else `error` with no change (REQ-0099, REQ-0054, REQ-0153); an
error never claims the value was saved (REQ-0095). A valid value for a
field not manually edited, or equal to its current value, is `apply`; for a
manually edited field it is `confirm` (REQ-0097, REQ-0098). The same
function runs again when the visitor accepts a confirmation, so an
acceptance applies only while the mode is still `capture` with voice and
the generation is still the current one (REQ-0101).

D6 — assumed: one confirmation is pending at a time; a new `confirm`
while one is pending answers the older call `rejected` and asks the new
one. A pending confirmation has no time limit: it ends with the visitor's
answer or with the close of the session.

### Screens

```yaml unit
id: capture-app
derived_from: frontend#capture-app
name: Capture app
responsibility: Composes the journey — holds the store, renders the screen of the current mode, turns visitor actions and voice events into journey events and starts voice sessions and submission attempts.
inputs:
  - {name: visitor action, type: VisitorAction, range: not applicable, unit: not applicable}
  - {name: voice event, type: JourneyEvent, range: not applicable, unit: not applicable}
outputs:
  - {name: rendered journey, type: JSX.Element, range: not applicable, unit: not applicable}
calls: [journey-reducer, field-catalog, capture-form, correction-form, brief-review, voice-control, voice-session, lead-client, flow-telemetry]
```

The store is a synchronous `dispatch` over `journey-reducer` read through
`useSyncExternalStore`, so `voice-session` reads the current state without
waiting for a render. It is the container: the screens are presentational
and get the field definitions of `field-catalog`, the state and the
callbacks from it as props. On review requested with voice open, it calls
`voice-session.close('review')` first and dispatches the review after the
close returns (REQ-0066, REQ-0142, REQ-0207). On submit confirmed it
dispatches, then calls `lead-client` with the trimmed nine values and
dispatches the outcome with the attempt number (REQ-0130, REQ-0194). Every
event, voice events included, goes through its `dispatch`, so it is the one
place that records flow boundaries in `flow-telemetry` (D13).

```yaml unit
id: capture-form
derived_from: frontend#capture-form
name: Capture form
responsibility: Renders the progressive capture — the contact fields, the corporate email, the one active project question with its skip, the message — and the compact rows of the answers already confirmed.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: fields, type: "readonly FieldDefinition[]", range: not applicable, unit: not applicable}
outputs:
  - {name: visitor action, type: VisitorAction, range: not applicable, unit: not applicable}
  - {name: compact row value width, type: int, range: {min: 0, max: 55}, unit: "% of row"}
  - {name: message rows, type: int, range: {min: 3, max: 3}, unit: rows}
calls: [glass-select]
```

"DATOS DE CONTACTO" shows `name`, `phone` and `company` from the start,
with no choice of manual or voice route (REQ-0030, REQ-0131). After the
contact step, "Correo Corporativo" (REQ-0135); after the email, the stacked
email row and the active question with its compact rows above, the value
cut with an ellipsis at 55 % of the row while the store keeps the full
value (REQ-0044, REQ-0049, REQ-0137, REQ-0139). Each question shows
"Prefiero no decir / Siguiente" (REQ-0050); a skipped question adds no
row. The message is a 3-row textarea where Enter inserts a line break
(REQ-0057). Each input carries the field's `maxLength` (ADR-0016) and no
`required` or `type="email"` validation of the browser (REQ-0039).

```yaml unit
id: glass-select
derived_from: frontend#glass-select
name: Glass select
responsibility: Lets the visitor pick one option of a catalog with mouse or keyboard as a combobox with a listbox.
inputs:
  - {name: options, type: "readonly {code: string, label: string}[]", range: not applicable, unit: not applicable}
  - {name: option count, type: int, range: {min: 4, max: 8}, unit: count}
outputs:
  - {name: chosen code, type: string, range: not applicable, unit: not applicable}
  - {name: highlighted index, type: int, range: {min: 0, max: 7}, unit: count}
```

Click, Enter, Space or ArrowDown opens the list; ArrowUp and ArrowDown move
without wrapping; Enter or click chooses; Escape or a mousedown outside
closes without choosing (REQ-0047, REQ-0051). It is keyed by the question,
so a new question mounts a closed list (REQ-0056). Eight options at most:
the largest catalog (7) plus the "Prefiero no decir" option of
`correction-form`.

D7 — assumed: the highlighted index starts at 0 each time the list opens
(pp#INV-11 leaves it to design).

```yaml unit
id: correction-form
derived_from: frontend#correction-form
name: Correction form
responsibility: Renders the nine fields at once for direct editing after a return from the brief, with the request for a new review.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: fields, type: "readonly FieldDefinition[]", range: not applicable, unit: not applicable}
outputs:
  - {name: visitor action, type: VisitorAction, range: not applicable, unit: not applicable}
calls: [glass-select]
```

The catalog fields use `glass-select` with a "Prefiero no decir" option
that sets `""`. Errors from the review check show next to their field
(REQ-0061).

```yaml unit
id: brief-review
derived_from: frontend#brief-review
name: Brief review
responsibility: Renders the brief and the state of its submission — the nine rows, the send and correct actions, the pending wait, the result of the last attempt and the acceptance.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
  - {name: fields, type: "readonly FieldDefinition[]", range: not applicable, unit: not applicable}
outputs:
  - {name: visitor action, type: VisitorAction, range: not applicable, unit: not applicable}
```

"TU BRIEF" lists `name, phone, company, email, projectType, budget,
timeline, industry, message` in that order, catalog fields by their labels
and an empty optional as "Sin especificar" (REQ-0059, REQ-0141). "ENVIAR
SOLICITUD" is disabled while `submitting` (REQ-0067). The result:

| Outcome | What it says |
|---|---|
| `accepted` | the request was received, without claiming the follow-up is done; it stays, no reset after 3500 ms or ever (REQ-0075, REQ-0128, REQ-0165, REQ-0203) |
| `rejected` | the data must be corrected; only the correction action (REQ-0070) |
| `failed`, `timeout`, `network` | it could not be confirmed and the same brief can be sent again; never that it was not delivered (REQ-0072, REQ-0073, REQ-0129) |

```yaml unit
id: voice-control
derived_from: frontend#voice-control
name: Voice control
responsibility: Renders the mic button, the orb and the voice state, the recoverable error of a session that failed or was ended by Gemini, and the confirmation of a voice proposal that would replace a manual edit.
inputs:
  - {name: state, type: JourneyState, range: not applicable, unit: not applicable}
outputs:
  - {name: visitor action, type: VisitorAction, range: not applicable, unit: not applicable}
```

The orb is `listening` and the label "ESCUCHANDO VOZ ACTIVA" only in
`voice-active`; in every other mode it is `solving` (REQ-0089, REQ-0149,
REQ-0109, REQ-0116). The mic button does nothing while `voice-starting`
(REQ-0083) and is hidden from `review` on. A `provider_busy` failure says
the voice service is busy, never that a number of sessions is in use
(REQ-0086). The recoverable error shows after a close with cause
`failure` — any start failure or `channel_error` — or `go_away`: it says
voice stopped, that the data is kept and that the mic can be pressed again;
a close by `visitor` or `review` shows none (REQ-0112, REQ-0151). The
confirmation names the field and shows both values, with accept and keep
actions (REQ-0098, REQ-0152).

### Voice session

```yaml unit
id: voice-session
derived_from: frontend#voice-session
name: Voice session
responsibility: Runs one voice activation — permission, one credential, one connection, the context, the tool calls and the audio — and closes it releasing every resource it acquired.
inputs:
  - {name: generation, type: int, range: {min: 1, max: 9007199254740991}, unit: count}
  - {name: start wait, type: number, range: {min: 0, max: 15000}, unit: ms}
  - {name: credential http status, type: int, range: {min: 100, max: 599}, unit: HTTP status code}
outputs:
  - {name: voice event, type: JourneyEvent, range: not applicable, unit: not applicable}
calls: [audio-io, live-channel, voice-proposal-resolver]
```

**Start**, for generation *g* already in `voice-starting`:

1. `audio-io.openMicrophone()`. Denied or no device → fail; the credential
   is never requested (REQ-0084, REQ-0085).
2. From here one `AbortController` covers the rest of the start, aborted at
   15000 ms (ADR-0015) or by `close`.
3. One `fetch('/api/voice-token', {method: 'POST', signal})` with no body
   (token-issuer `token-request-guard` refuses any). A failure → fail; no
   connection (REQ-0094). Each activation requests its own credential,
   never a kept one (REQ-0118). The answer is classified, each case apart so
   none is guessed:

   | Answer | Start outcome |
   |---|---|
   | 200 with a non-blank `token` | the credential |
   | `voice_unavailable`, `provider_busy`, `provider_timeout`, `provider_error`, `internal_error` of token-issuer | fail with that code |
   | 429 of the WAF (ADR-0004) | fail `rate_limited` |
   | any other status or body | fail `http_error` |
   | fetch rejected | fail `network`, or `start_timeout` when the bound fired |

4. `live-channel.connect(token, signal)`, once; a failed handshake → fail
   `connect_failed`, no retry (REQ-0088, REQ-0151).
5. On `setup-complete`, `live-channel.sendContext()` with the text built
   from the current values — the key and value (a code, for a catalog
   field) of each field already filled, never as a system instruction
   (REQ-0090, REQ-0119, REQ-0158); then `voice-ready(g)`, the microphone
   chunks start to flow, and the start bound is cleared (REQ-0089).

**Tool calls.** Only `llenar_campo` of generation *g* is handled; any other
name is ignored (threat *voice-channel* E). `voice-proposal-resolver`
decides; `apply` is dispatched and rendered (`flushSync`) before `ok` is
sent, so the field shows the value before Gemini hears it was saved
(REQ-0097); `confirm` is dispatched and answered when the visitor decides:
*accept* runs the resolver again (REQ-0101) and, if the value still applies,
dispatches and renders it, then answers `ok`; *keep* leaves the manual value
and answers `rejected` (REQ-0098, REQ-0152). Both answers carry the pending
call's id, go on the channel of the same generation and never the value;
that answer ends the call's `voz_campos` attempt (D13). `error` is answered
at once. Every answer goes through `live-channel` of
generation *g* with the call's id, exactly one per call (REQ-0096,
REQ-0132, REQ-0154). Each call and its resolution is also a voice event,
so `capture-app` can record it.

**Channel failure.** `live-channel` reporting `error`, or `closed` that
`voice-session` did not ask for, closes the session with cause `failure`:
code `channel_error` in `voice-active`, code `connect_failed` in
`voice-starting` (after the handshake, before `setup-complete`, the start
fails like a failed handshake). `go-away` closes it with cause `go_away`.
In every case the close below runs: every resource is released, nothing
reconnects, and `capture` comes back with the data kept, a pending
confirmation cancelled without an answer because its channel is gone, and
the recoverable error of `voice-control` (REQ-0102, REQ-0112, REQ-0151).

**Close**, with a cause — `visitor`, `review`, `failure` (with a code),
`go_away`: idempotent; aborts the start, stops the microphone and the
playback through `audio-io`, closes the socket, detaches every handler, and
only then hands `voice-closed(g, cause)` to `capture-app` (REQ-0091,
REQ-0109, REQ-0156). It never reconnects (REQ-0103, REQ-0112) and never
claims the provider released its quota (REQ-0113). After close, a late
message of *g* finds no handler; if one is already queued, the generation
check drops it, unanswered (REQ-0100, REQ-0115).

D8 — assumed: the start bound runs from permission granted to the context
sent; the permission prompt waits on the visitor and is not bounded.

D9 — assumed: the context is sent with `sendClientContent` and
`turnComplete: false`, so the assistant waits for the visitor to speak.

D10 — to verify in integration with token-issuer D4: that a Live session
opens on v1beta with the credential; the frontend creates its client with
`apiKey` = the credential and `httpOptions.apiVersion: 'v1beta'`
(ADR-0002).

```yaml unit
id: audio-io
derived_from: frontend#audio-io
name: Audio input and output
responsibility: Holds the browser's audio devices for one session — the microphone as 16 kHz PCM16 chunks and the playback of the assistant's 24 kHz PCM16 audio — and stops both at once.
inputs:
  - {name: assistant chunk, type: "base64 string, audio/pcm;rate=24000", range: not applicable, unit: not applicable}
  - {name: playback sample rate, type: int, range: {min: 24000, max: 24000}, unit: Hz}
outputs:
  - {name: microphone, type: "{kind: 'open'} | {kind: 'denied' | 'unavailable'}", range: not applicable, unit: not applicable}
  - {name: microphone chunk, type: "base64 string, audio/pcm;rate=16000", range: not applicable, unit: not applicable}
  - {name: capture sample rate, type: int, range: {min: 16000, max: 16000}, unit: Hz}
  - {name: chunk length, type: int, range: {min: 1600, max: 1600}, unit: samples}
```

`openMicrophone()` is `getUserMedia({audio: true})`; an `AudioWorklet`
downsamples to 16000 Hz mono PCM16 and posts 1600-sample chunks (100 ms).
`play(chunk)` queues `AudioBufferSourceNode`s back to back; `flush()` on
Gemini's `interrupted` drops the queue. `stop()` calls
`MediaStreamTrack.stop()` on every track at once, stops every playing node,
closes both `AudioContext`s and drops any later chunk (REQ-0091, REQ-0109,
REQ-0156, vx#INV-1).

D11 — assumed: 100 ms chunks, within the range Gemini Live accepts for
realtime input.

```yaml unit
id: live-channel
derived_from: frontend#live-channel
name: Live channel
responsibility: Holds one direct WebSocket session with Gemini Live opened with an ephemeral credential and translates its messages to and from the session's events.
inputs:
  - {name: credential, type: string, range: not applicable, unit: not applicable}
  - {name: signal, type: AbortSignal, range: not applicable, unit: not applicable}
outputs:
  - {name: event, type: "{kind: 'setup-complete'} | {kind: 'audio', data: string} | {kind: 'interrupted'} | {kind: 'tool-call', id: string, name: string, args: unknown} | {kind: 'go-away'} | {kind: 'closed'} | {kind: 'error'}", range: not applicable, unit: not applicable}
```

`new GoogleGenAI({apiKey: credential, httpOptions: {apiVersion:
'v1beta'}}).live.connect({model: 'gemini-3.8-live', config:
{responseModalities: [AUDIO]}, callbacks})`: no system instruction and no
tools from the browser, both come locked in the credential (architecture
*Gemini*, REQ-0090). Sends: `sendRealtimeInput` with audio,
`sendClientContent` with the context, `sendToolResponse` with
`{id, name: 'llenar_campo', response: {result: 'ok' | 'rejected' |
'error'}}` — never the value. No `sessionResumption`; a GoAway is reported,
not handled (REQ-0103). `close()` closes the socket.

### Submission

```yaml unit
id: lead-client
derived_from: frontend#lead-client
name: Lead client
responsibility: Sends one reviewed brief to /api/lead, waits at most 10 s, and classifies the answer of that attempt.
inputs:
  - {name: brief, type: "Record<FieldKey, string>", range: not applicable, unit: not applicable}
outputs:
  - {name: outcome, type: "{kind: 'accepted'} | {kind: 'rejected', fields: FieldKey[]} | {kind: 'failed', status: number} | {kind: 'timeout'} | {kind: 'network'}", range: not applicable, unit: not applicable}
  - {name: client wait, type: number, range: {min: 0, max: 9500}, unit: ms}
  - {name: http status, type: int, range: {min: 100, max: 599}, unit: HTTP status code}
```

`fetch('/api/lead', {method: 'POST', headers: {'Content-Type':
'application/json'}, body: JSON.stringify(brief), signal:
AbortSignal.timeout(9500)})`, the body exactly the nine keys and nothing
else (lead-submitter `lead-brief-schema`). The signal covers the answer's
body too, so the wait ends at 10 s at most (REQ-0144). REQ-0144's 10 s is an
end-to-end ceiling from the visitor's confirmation until the attempt is no
longer pending (the architect's answer on pull request #32): a timer fires at
or after its delay and the event loop adds its own lateness, so the signal is
set at 9500 ms, keeping a 500 ms margin. Classification:

| Answer | outcome |
|---|---|
| 202 | `accepted` — the only acceptance (REQ-0068) |
| 400 `invalid_brief` | `rejected` with the named fields that are keys of the catalog |
| any other 4xx except 429 | `rejected` with no fields |
| 429 (WAF), 5xx, any other status | `failed` with the status — 504 `delivery_timeout` included: receipt uncertain (REQ-0073) |
| the signal fired | `timeout` |
| fetch rejected otherwise | `network` |

No retry inside: a retry is a new attempt the visitor confirms (REQ-0082,
REQ-0143).

D12 — assumed: a 2xx other than 202, which lead-submitter never sends, is
`failed`, not acceptance.

### Telemetry

```yaml unit
id: flow-telemetry
derived_from: frontend#flow-telemetry
name: Flow telemetry
responsibility: Turns a flow boundary into its allowlisted tbo event — start, end or error with the flow's requirement and the attempt's correlation id — and hands it to Faro without ever failing or waiting.
inputs:
  - {name: flow, type: "'contacto' | 'correo' | 'preguntas_proyecto' | 'mensaje_brief' | 'envio' | 'voz_inicio' | 'voz_campos' | 'voz_cierre' | 'recorrido_general'", range: not applicable, unit: not applicable}
  - {name: phase, type: "'start' | 'end' | 'error'", range: not applicable, unit: not applicable}
  - {name: outcome, type: "OutcomeCode | undefined", range: not applicable, unit: not applicable}
  - {name: attempt key, type: "string | undefined", range: not applicable, unit: not applicable}
outputs:
  - {name: event, type: "{event: string, requirement: string, correlation_id: string, outcome?: OutcomeCode}", range: not applicable, unit: not applicable}
  - {name: event names, type: int, range: {min: 27, max: 27}, unit: count}
```

`start` opens an attempt with `crypto.randomUUID()`; `end` or `error`
closes it with the same id; an `end` or `error` with no open attempt is
dropped. Attempts are kept per flow and attempt key: every flow has one
attempt at a time and no key, except `voz_campos`, whose key is the
`llenar_campo` call's id, so two calls open at once (D6) each pair their
`start` with their own `end` or `error`. The requirement is fixed per flow: contacto REQ-0166,
correo REQ-0169, preguntas_proyecto REQ-0172, mensaje_brief REQ-0175, envio
REQ-0180, voz_inicio REQ-0183, voz_campos REQ-0185, voz_cierre REQ-0187,
recorrido_general REQ-0188. `outcome` is a closed set of codes (`required`,
`invalid_email`, `off_catalog`, `unknown_field`, `invalid_value`,
`rejected`, `failed`, `timeout`, `network`, `aborted`, `cancelled`, `mic_denied`,
`mic_unavailable`, the credential failure codes, `connect_failed`,
`start_timeout`, `go_away`, `channel_error`): never a value, a field
content, audio or a credential (REQ-0167, REQ-0179).

**Faro.** Initialized once with `url` from `VITE_FARO_URL`, `app: {name:
'tbo-capture'}`, `instrumentations: []` (no automatic errors, console, web
vitals, fetch or session capture), session tracking off, and a
`beforeSend` that passes only an item of type event whose name is one of
the 27 `tbo.*` names and whose attributes are only `requirement`,
`correlation_id` and `outcome`, and strips the item's metadata to the app
name (ADR-0017). Anything else returns `null`. `pushEvent` runs in
`try/catch` and is never awaited; the SDK's transport failures stay inside
it, so a failing, throwing or silent collector changes and delays nothing
(REQ-0093, REQ-0104, REQ-0114, REQ-0168, REQ-0190). Without a valid
`VITE_FARO_URL` Faro is never initialized and events are dropped.

D13 — assumed, the attempt of each flow, all recorded by `capture-app` from
the events it dispatches:

| Flow | start | end | error |
|---|---|---|---|
| contacto | Continuar on `contact` | step moved on | `required` |
| correo | Continuar on `email` | step moved on | `required`, `invalid_email` |
| preguntas_proyecto | a question becomes active | chosen or skipped | `off_catalog` for a voice value on that question |
| mensaje_brief | review requested | brief rendered | review refused (`required`, `invalid_email`) |
| envio | attempt sent | 202 | `rejected`, `failed`, `timeout`, `network` (REQ-0081) |
| voz_inicio | mic pressed | `voice-active` | the failure code, or `aborted` by review |
| voz_campos, keyed by the call's id | `llenar_campo` received | `ok` or `rejected` sent | `unknown_field`, `invalid_value`; `cancelled` when the session closes with the call's confirmation pending, no answer sent (REQ-0107, REQ-0102) |
| voz_cierre | close begun | resources released after `visitor` or `review` | `go_away`, `channel_error`, a start failure (REQ-0197) |
| recorrido_general | page load, or a retry after a failure | 202 | the delivery outcome that was not 202 |

The journey events are their own attempt, never a copy of a subflow's event
(REQ-0188). The correlation id is the browser's: the servers make their own
and accept none from the client (token-issuer D6, lead-submitter D8).

D14 — to verify in the unit's tests against 2.14.0: that
`instrumentations: []` and session tracking off leave no automatic signal,
and that `beforeSend` sees every item, metadata included.

D15 — the collector's allowed origins in Grafana Cloud are a configuration
review item (architecture *Open items*), not code.

## Open steps and copy

D16 — open: the wording of the base system instruction token-issuer locks
into the credential. What it must do is set: speak Spanish, ask for the
fields of `field-catalog`, call `llenar_campo` with the exact keys and
codes, never say the request was sent, and never ask for payment or an
account (REQ-0125, REQ-0203). The words are what the visitor hears. ⚠

D17 — open: the copy that no requirement fixes — the recoverable voice
error, the confirmation of a voice replacement, the correction and review
buttons, the pending, rejected, failed and accepted messages. The rules in
*brief-review* and *voice-control* say what each may and may not claim. ⚠

## Decisions and assumptions

| # | What | Status |
|---|---|---|
| ADR-0015 | Voice start bound 15000 ms from permission to context sent | accepted by the person |
| ADR-0016 | Text field limits name 120, phone 40, company 120, email 254, message 4000 | accepted by the person |
| ADR-0017 | Faro items carry only the allowlisted attributes and the app name | accepted by the person |
| D1 | `llenar_campo(campo, valor)` built from the catalog | assumed |
| D2 | Voice answers ahead of the form are stacked when reached | assumed ⚠ |
| D3 | What counts as a manual edit | assumed |
| D4 | The brief lives in memory only; a reload starts over | assumed |
| D5 | Correction edits all nine fields at once | assumed |
| D6 | One pending confirmation; no time limit | assumed |
| D7 | The list highlights the first option on open | assumed |
| D8 | The start bound does not include the permission prompt | assumed |
| D9 | The context does not make the assistant speak first | assumed |
| D10 | v1beta Live session with the credential | to verify in integration |
| D11 | 100 ms microphone chunks | assumed |
| D12 | A 2xx other than 202 is a failure | assumed |
| D13 | The attempt of each of the nine flows | assumed |
| D14 | Faro 2.14.0 sends no automatic signal with this setup | to verify in tests |
| D15 | Faro collector allowed origins | configuration review |
| D16 | Wording of the base system instruction | open ⚠ |
| D17 | Copy no requirement fixes | open ⚠ |
