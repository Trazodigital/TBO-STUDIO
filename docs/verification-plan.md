# Verification plan

Stage 5 (SWE.4 BP1). The unit section is written before the first unit test
(enforce_test_first_skill). Other sections and components grow it; it is never
rewritten.

```yaml verification_plan
contract: verification_plan.v1
unit:
  techniques:
    - one test per acceptance criterion of the requirements the component meets
    - boundary values at every range limit of every input (min, max, just outside)
    - every error case of the acceptance criteria and every row of the design's outcome tables
    - test doubles for every call that leaves the unit (provider, log receiver, clock, timers, waitUntil)
    - security templates of the catalog at the trusted end of each boundary interface, marked @security
    - start-up stop on a missing or invalid required environment variable, marked @env
  pass_fail_criteria: every selected unit test passes; a failing test blocks the merge
  entry_criteria:
    - the detailed design of the component is merged
    - the component's tests and stubs are in a test-only commit and fail on the stubs (red run)
  exit_criteria:
    - every unit test passes
    - line coverage reaches the minimum below
  infrastructure:
    - Vitest 5.1.0 test runner on Node.js 24.22.3
    - vi.fn and vi.spyOn for test doubles; no database, network, process or real clock
    - '@vitest/coverage-v8 5.1.0 for coverage'
  selection: every unit test on every pull request
  regression: all unit tests run again on every change
  coverage: {metric: lines, minimum: 80}
  suites:
    unit:
      tool: vitest
      run: npm ci --no-audit --no-fund --silent && ./node_modules/.bin/vitest run --dir src --reporter=default --reporter=junit --outputFile.junit=reports/unit/junit.xml --coverage.enabled=true --coverage.provider=v8 --coverage.reporter=cobertura --coverage.reportOnFailure=true --coverage.reportsDirectory=reports/unit/coverage
      results: reports/unit/junit.xml
      coverage: reports/unit/coverage/cobertura-coverage.xml
      test_files: ["**/*.test.ts", "**/*.test.tsx"]
```

## Assumptions of the unit tests

Settled by the tester without asking (derive_unit_tests_plugin, *Ask*); the
reviewer agent judges each one.

- **Coverage** — line coverage, minimum 80 %, over `src/`. The Cobertura
  report is written even when tests fail (`coverage.reportOnFailure`), so a
  red run still leaves the coverage file the gates read.
- **Time budget** — the default (120 s for the suite, 0.5 s per test); no
  tighter budget was asked for.

### token-issuer

Tests in `src/token-issuer/`.

- **Signatures.** Taken from the units' inputs and outputs, one module per
  unit named after it: `guardTokenRequest({method, declaredBodyLength, body})`
  → `{verdict, bodyBytesRead}`; `readIssuerConfig(env)` → a frozen
  `{mode: 'ready', geminiApiKey, sessionStartWindowSeconds,
  tokenExpirySeconds, loki}` or `{mode: 'unconfigured', reason, loki}`, the
  reason naming the setting, never its value; `buildLiveConnectConstraints()`;
  `geminiClientOptions(apiKey)` and `createGeminiTokenSource({authTokens,
  now}).issue({sessionStartWindowSeconds, tokenExpirySeconds})` →
  `{outcome, upstreamWaitMs}`; `buildTokenResponse(outcome, correlationId)` →
  `{response, status}`; `createTokenLogSink({loki, destination, fetch, now,
  timeLeftMs, abortAfter})` with `record({event, correlationId, outcome,
  status, elapsedMs})` and `push()` → `{pushWaitMs}`; the composition root
  `src/api/voice-token.ts` default-exports `{fetch(request)}`.
- **Seams.** The handler is `handleVoiceTokenRequest(request, deps)` in
  `src/token-issuer/voice-token-handler.ts`, returning `{response,
  correlationId}`, with deps `{config, tokenSource, logSink, waitUntil,
  newCorrelationId, now}`; the composition root
  `src/api/voice-token.ts` (stage 6) wires the real adapters. Doubles replace
  only what leaves the component: the Gemini `authTokens` port, the log sink,
  `waitUntil`, the correlation id generator, the clock, the Loki `fetch`, the
  standard-output destination, the time left before the deadline and the
  abort timer. `token-request-guard` and `token-response` run for real inside
  the handler tests.
- **Guard.** A `Content-Length` that is not a number reaches the guard as
  `NaN`; a negative declared length is refused; a first chunk above 65536
  bytes is refused and nothing after it is read (D1).
- **Gemini token source.** Windows just outside 1..86400 s are refused by the
  unit as `failed` without calling Gemini; times are written with
  `toISOString()`; the SDK's 5000 ms timeout surfaces as an error named
  `AbortError` (to verify in integration, D4); a 429 is an `ApiError` with
  `status: 429`.
- **Constraints.** `llenar_campo` takes `campo` (enum of the nine field keys)
  and `valor`, both required (frontend D1); only a non-blank base instruction
  is checked, its wording being open (frontend D16).
- **Loki settings.** Invalid means a push URL that is not `https://`, or a
  blank user or token.
- **Log sink.** An elapsed time outside 0..10000 ms is written without
  `elapsed_ms`; a negative time left skips the push; a time left above
  10000 ms is still bounded at 2000 ms. Each line reaches standard output
  when recorded; Loki gets one push on `push()`; `pushWaitMs` is the time
  the push took on the sink's clock.
- **Handler.** A log sink that throws while recording never turns the answer
  into an error (REQ-0087); a client-sent `X-Correlation-Id` is ignored (D6).
- **Start-up stop.** Shown at the composition root: a required setting
  missing or invalid at cold start gives 503 `voice_unavailable` and Gemini is
  never called; the GoogleGenAI client and `waitUntil` are the only module
  doubles.
- **Measurements.** No requirement the component meets is measured by the
  *unit* suite (REQ-0087 integration, REQ-0181 security): no measurement test.
