// @unit[lead-handler]
// Unit tests of lead-handler (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0069, REQ-0195, REQ-0200 (invalid payload 4xx, webhook never called),
// REQ-0127, REQ-0163 (validation precedes the commercial boundary), REQ-0145, REQ-0071,
// REQ-0074, REQ-0146, REQ-0164 (202 only on receipt), REQ-0076, REQ-0178 (no protected data
// in events), REQ-0078 (Loki never changes or delays the answer), REQ-0147, REQ-0196
// (configured destination), REQ-0204 (nothing kept, no lead store); events of REQ-0180.
// D8 (server correlation id), D9 (validation before configuration).
// Interface lead-request (frontend -> lead-submitter) crosses the trust boundary
// (input-validation); validated-delivery and lead-logs leave it (stored-data).
//
// Assumption: as the design says ("tests wire doubles"), only the calls that leave the
// component are doubles here — the fake lead webhook (the webhook client port), the
// in-memory log sink, waitUntil, the correlation id generator and the clock.
// lead-request-guard, lead-brief-schema and lead-response, pure units of the same
// component, run for real inside the handler.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LeadBrief } from './lead-brief-schema';
import { handleLeadRequest, type LeadHandlerDeps } from './lead-handler';
import type { LeadLogRecord } from './lead-log-sink';
import type { SubmitterConfig } from './submitter-config';
import type { DeliveryResult } from './lead-webhook-client';

const ENDPOINT = 'https://tbo.example.test/api/lead';
const WEBHOOK = 'https://script.google.com/macros/s/CANARY-DEPLOYMENT/exec';
const SECRET = 'CANARY-WEBHOOK-SECRET-3c9e';
const ID = '5d1e7a2c-3b4f-4e6a-9c8d-1f2e3a4b5c6d';

const BRIEF: LeadBrief = {
  name: 'Canary Visitor',
  phone: '+52 55 0000 1111',
  company: 'CANARY-COMPANY',
  email: 'canary.visitor@example.com',
  projectType: 'landing',
  budget: '10to20k',
  timeline: '1to3',
  industry: 'retail',
  message: 'CANARY-MESSAGE line one\nline two',
};

const READY: SubmitterConfig = { mode: 'ready', webhookUrl: new URL(WEBHOOK), webhookSecret: SECRET, loki: null };
const UNCONFIGURED: SubmitterConfig = { mode: 'unconfigured', reason: 'LEAD_WEBHOOK_URL', loki: null };
const RECEIVED: DeliveryResult = { outcome: { kind: 'received' }, upstreamWaitMs: 900, redirectsFollowed: 1 };

const CANARIES = /CANARY|canary\.visitor|0000 1111/;

function lead(
  body: unknown = BRIEF,
  options: { method?: string; contentType?: string | null; headers?: Record<string, string> } = {},
) {
  const method = options.method ?? 'POST';
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  const contentType = options.contentType === undefined ? 'application/json' : options.contentType;
  if (contentType !== null) headers['Content-Type'] = contentType;
  const hasBody = method !== 'GET' && method !== 'HEAD';
  return new Request(ENDPOINT, {
    method,
    headers,
    body: hasBody ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

function harness(
  options: { config?: SubmitterConfig; result?: DeliveryResult; deliver?: () => Promise<DeliveryResult> } = {},
) {
  const clock = { t: Date.UTC(2026, 10, 29, 12, 0, 0) };
  const records: LeadLogRecord[] = [];
  const deliver = vi.fn(options.deliver ?? (async () => options.result ?? RECEIVED));
  const logSink = {
    record: vi.fn((record: LeadLogRecord) => void records.push(record)),
    push: vi.fn(async () => ({ pushWaitMs: 0 })),
  };
  const waitUntil = vi.fn((promise: Promise<unknown>) => {
    void promise.catch(() => undefined);
  });
  const deps: LeadHandlerDeps = {
    config: options.config ?? READY,
    webhookClient: { deliver },
    logSink,
    waitUntil,
    newCorrelationId: () => ID,
    now: () => clock.t,
  };
  return { deps, deliver, logSink, records, waitUntil, clock };
}

const failed = (upstream_status: number | null): DeliveryResult => ({
  outcome: { kind: 'failed', upstream_status },
  upstreamWaitMs: 300,
  redirectsFollowed: 0,
});
const timedOut: DeliveryResult = { outcome: { kind: 'timeout' }, upstreamWaitMs: 8000, redirectsFollowed: 0 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('lead-handler — a valid brief is delivered once (REQ-0074, REQ-0164, REQ-0147, REQ-0196)', () => {
  // @unit[lead-handler]
  it('answers 202 {"status":"accepted"} when the integration confirms receipt', async () => {
    const { deps } = harness();
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json()]).toEqual([202, { status: 'accepted' }]);
  });

  // @unit[lead-handler]
  it('delivers the validated brief once to the configured URL with the configured secret', async () => {
    const { deps, deliver } = harness();
    await handleLeadRequest(lead(), deps);
    const [brief, url, secret] = (deliver.mock.calls[0] ?? []) as unknown as [LeadBrief, URL, string];
    expect([deliver.mock.calls.length, brief, String(url), secret]).toEqual([1, BRIEF, WEBHOOK, SECRET]);
  });

  /** REQ-0127, REQ-0163 happy: what crosses the boundary is the validated, trimmed brief. */
  // @unit[lead-handler]
  it('delivers the trimmed brief, never the raw payload', async () => {
    const { deps, deliver } = harness();
    const padded = Object.fromEntries(Object.entries(BRIEF).map(([key, value]) => [key, ` ${value}  `]));
    await handleLeadRequest(lead(padded), deps);
    expect((deliver.mock.calls[0] as unknown[] | undefined)?.[0]).toEqual(BRIEF);
  });

  /** REQ-0145 error: a well-formed personal address is never refused. */
  // @unit[lead-handler]
  it('delivers a brief whose email is on a personal domain', async () => {
    const { deps, deliver } = harness();
    const { response } = await handleLeadRequest(lead({ ...BRIEF, email: 'visitor@gmail.com' }), deps);
    expect([response.status, deliver.mock.calls.length]).toEqual([202, 1]);
  });

  /** Concurrency: no shared deduplication state, so a retried submission reaches the webhook again. */
  // @unit[lead-handler]
  it('delivers each submission on its own: the same brief sent twice is delivered twice', async () => {
    const { deps, deliver } = harness();
    await handleLeadRequest(lead(), deps);
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, deliver.mock.calls.length]).toEqual([202, 2]);
  });

  // @unit[lead-handler]
  it('makes no network call of its own: delivery goes only through the injected webhook client', async () => {
    const globalFetch = vi.spyOn(globalThis, 'fetch');
    const { deps, deliver } = harness();
    await handleLeadRequest(lead(), deps);
    expect([deliver.mock.calls.length, globalFetch.mock.calls.length]).toEqual([1, 0]);
  });
});

describe('lead-handler — a failure is never an acceptance (REQ-0074, REQ-0146, REQ-0164 error, REQ-0080)', () => {
  // @unit[lead-handler]
  it.each([
    ['a 5xx of the webhook', failed(500), 502, 'delivery_failed'],
    ['a 2xx text/html or JSON error', failed(200), 502, 'delivery_failed'],
    ['a network failure', failed(null), 502, 'delivery_failed'],
    ['a lapsed upstream wait', timedOut, 504, 'delivery_timeout'],
  ])('answers %s with its status and error code only', async (_label, result, status, error) => {
    const { deps } = harness({ result });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json()]).toEqual([status, { error }]);
  });

  // @unit[lead-handler] @security[stored-data]
  it('answers an unexpected exception as 500 internal_error with no detail', async () => {
    const { deps } = harness({
      deliver: async () => {
        throw new Error(`boom posting to ${WEBHOOK} with ${SECRET}`);
      },
    });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.text()]).toEqual([500, '{"error":"internal_error"}']);
  });
});

describe('lead-handler — invalid requests never reach the webhook (REQ-0069, REQ-0195, REQ-0200, REQ-0127, REQ-0163)', () => {
  // @unit[lead-handler] @security[input-validation]
  it('answers an invalid email with 400 invalid_brief naming the field, and never calls the webhook', async () => {
    const { deps, deliver } = harness();
    const { response } = await handleLeadRequest(lead({ ...BRIEF, email: 'not-an-email' }), deps);
    expect([response.status, await response.json(), deliver.mock.calls.length]).toEqual([
      400,
      { error: 'invalid_brief', fields: ['email'] },
      0,
    ]);
  });

  // @unit[lead-handler] @security[input-validation]
  it.each([
    ['a missing name', { ...BRIEF, name: '   ' }],
    ['a value outside its catalog', { ...BRIEF, budget: '1M' }],
    ['an unknown key', { ...BRIEF, admin: true }],
    ['a client-sent secret', { ...BRIEF, secret: 'guess' }],
    ['a client-sent correlation_id (D8)', { ...BRIEF, correlation_id: 'client-id' }],
    ['a JSON array', [BRIEF]],
  ])('answers %s with 400 and never calls the webhook', async (_label, body) => {
    const { deps, deliver } = harness();
    const { response } = await handleLeadRequest(lead(body), deps);
    expect([response.status, deliver.mock.calls.length]).toEqual([400, 0]);
  });

  // @unit[lead-handler] @security[input-validation]
  it('answers a body that is not JSON with 400 invalid_request and never calls the webhook', async () => {
    const { deps, deliver } = harness();
    const { response } = await handleLeadRequest(lead('{"name":'), deps);
    expect([response.status, await response.json(), deliver.mock.calls.length]).toEqual([
      400,
      { error: 'invalid_request' },
      0,
    ]);
  });

  // @unit[lead-handler] @security[input-validation]
  it.each(['GET', 'OPTIONS', 'PUT', 'DELETE'])(
    'answers a %s with 405 and Allow: POST, never calling the webhook',
    async (method) => {
      const { deps, deliver } = harness();
      const { response } = await handleLeadRequest(lead(BRIEF, { method }), deps);
      expect([response.status, response.headers.get('allow'), deliver.mock.calls.length]).toEqual([405, 'POST', 0]);
    },
  );

  /** ADR-0004, D10: a cross-site simple request cannot reach the webhook. */
  // @unit[lead-handler] @security[input-validation]
  it.each(['text/plain', 'application/x-www-form-urlencoded', null])(
    'answers Content-Type %j with 415 and never calls the webhook',
    async (contentType) => {
      const { deps, deliver } = harness();
      const { response } = await handleLeadRequest(lead(BRIEF, { contentType }), deps);
      expect([response.status, deliver.mock.calls.length]).toEqual([415, 0]);
    },
  );

  // @unit[lead-handler] @security[input-validation]
  it('answers a body above 32768 bytes with 413 and never calls the webhook', async () => {
    const { deps, deliver } = harness();
    const { response } = await handleLeadRequest(lead({ ...BRIEF, message: 'x'.repeat(40000) }), deps);
    expect([response.status, deliver.mock.calls.length]).toEqual([413, 0]);
  });

  /** Threat lead-request I: error answers never echo the input. */
  // @unit[lead-handler] @security[input-validation]
  it('never echoes a submitted value in a refusal', async () => {
    const { deps } = harness();
    const { response } = await handleLeadRequest(lead({ ...BRIEF, email: 'CANARY-NOT-AN-EMAIL' }), deps);
    const visible = (await response.text()) + JSON.stringify([...response.headers.entries()]);
    expect([response.status, CANARIES.test(visible)]).toEqual([400, false]);
  });
});

describe('lead-handler — configuration is read after validation (D9)', () => {
  // @unit[lead-handler]
  it('answers a valid brief with 503 delivery_unavailable in unconfigured mode, never calling the webhook', async () => {
    const { deps, deliver } = harness({ config: UNCONFIGURED });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json(), deliver.mock.calls.length]).toEqual([
      503,
      { error: 'delivery_unavailable' },
      0,
    ]);
  });

  /** D9: an invalid brief is the visitor's to correct (4xx) whatever the server's state. */
  // @unit[lead-handler]
  it('answers an invalid brief with 400, not 503, even in unconfigured mode', async () => {
    const { deps } = harness({ config: UNCONFIGURED });
    const { response } = await handleLeadRequest(lead({ ...BRIEF, email: 'nope' }), deps);
    expect(response.status).toBe(400);
  });
});

describe('lead-handler — correlation id (D8)', () => {
  // @unit[lead-handler]
  it('returns the correlation id it created, the same as X-Correlation-Id', async () => {
    const { deps } = harness();
    const { response, correlationId } = await handleLeadRequest(lead(), deps);
    expect([correlationId, response.headers.get('X-Correlation-Id')]).toEqual([ID, ID]);
  });

  // @unit[lead-handler] @security[input-validation]
  it('ignores a correlation id sent by the client in a header', async () => {
    const { deps } = harness();
    const request = lead(BRIEF, { headers: { 'X-Correlation-Id': 'client-chosen-id' } });
    const { response } = await handleLeadRequest(request, deps);
    expect(response.headers.get('X-Correlation-Id')).toBe(ID);
  });
});

describe('lead-handler — delivery events (REQ-0180, REQ-0071)', () => {
  // @unit[lead-handler]
  it('records .start then .end with status 202 and outcome accepted, under the request correlation id', async () => {
    const { deps, records } = harness();
    await handleLeadRequest(lead(), deps);
    expect(records.map((r) => [r.event, r.correlationId, r.status, r.outcome])).toEqual([
      ['tbo.envio.start', ID, undefined, undefined],
      ['tbo.envio.end', ID, 202, 'accepted'],
    ]);
  });

  // @unit[lead-handler]
  it.each([
    ['a 405', () => lead(BRIEF, { method: 'GET' }), {}, 405, 'method_not_allowed'],
    ['a 415', () => lead(BRIEF, { contentType: 'text/plain' }), {}, 415, 'unsupported_media_type'],
    ['a 413', () => lead({ ...BRIEF, message: 'x'.repeat(40000) }), {}, 413, 'body_too_large'],
    ['a malformed body', () => lead('{'), {}, 400, 'invalid_request'],
    ['an invalid brief', () => lead({ ...BRIEF, email: 'x' }), {}, 400, 'invalid_brief'],
    ['unconfigured mode', () => lead(), { config: UNCONFIGURED }, 503, 'delivery_unavailable'],
    ['a failed delivery', () => lead(), { result: failed(500) }, 502, 'delivery_failed'],
    ['a timeout', () => lead(), { result: timedOut }, 504, 'delivery_timeout'],
  ])(
    'records .error in place of .end on %s, with its status and error code',
    async (_label, request, options, status, outcome) => {
      const { deps, records } = harness(options);
      await handleLeadRequest(request(), deps);
      expect(records.map((r) => [r.event, r.status, r.outcome])).toEqual([
        ['tbo.envio.start', undefined, undefined],
        ['tbo.envio.error', status, outcome],
      ]);
    },
  );

  // @unit[lead-handler]
  it('records .error with status 500 and internal_error for an unexpected exception', async () => {
    const { deps, records } = harness({
      deliver: async () => {
        throw new Error('boom');
      },
    });
    await handleLeadRequest(lead(), deps);
    expect(records.at(-1)).toMatchObject({ event: 'tbo.envio.error', status: 500, outcome: 'internal_error' });
  });

  /** REQ-0071 happy: a failure the backend observed is logged with the webhook's status. */
  // @unit[lead-handler]
  it('hands the observed upstream status of a failed delivery to the sink', async () => {
    const { deps, records } = harness({ result: failed(503) });
    await handleLeadRequest(lead(), deps);
    expect(records.at(-1)).toMatchObject({ event: 'tbo.envio.error', outcome: 'delivery_failed', upstreamStatus: 503 });
  });

  /** REQ-0071 error: with no HTTP answer, no status and no reception are invented. */
  // @unit[lead-handler]
  it('hands no upstream status, and records no .end, when the network failed before any answer', async () => {
    const { deps, records } = harness({ result: failed(null) });
    await handleLeadRequest(lead(), deps);
    const last = records.at(-1);
    expect([records.some((r) => r.event === 'tbo.envio.end'), last?.event, last?.upstreamStatus ?? null]).toEqual([
      false,
      'tbo.envio.error',
      null,
    ]);
  });

  // @unit[lead-handler]
  it('records the elapsed time from the request start on its clock', async () => {
    const h = harness();
    h.deliver.mockImplementation(async () => {
      h.clock.t += 900;
      return { outcome: { kind: 'received' as const }, upstreamWaitMs: 900, redirectsFollowed: 1 };
    });
    await handleLeadRequest(lead(), h.deps);
    expect(h.records.at(-1)?.elapsedMs).toBe(900);
  });
});

describe('lead-handler — events carry no protected data (REQ-0076, REQ-0178, REQ-0204)', () => {
  // @unit[lead-handler] @security[stored-data]
  it.each([
    ['an acceptance', () => lead(), {}],
    ['a rejection', () => lead({ ...BRIEF, email: 'CANARY-NOT-AN-EMAIL' }), {}],
    ['a delivery failure', () => lead(), { result: failed(500) }],
    [
      'an unexpected exception',
      () => lead(),
      {
        deliver: async () => {
          throw new Error(`failed ${WEBHOOK} ${SECRET} for canary.visitor@example.com`);
        },
      },
    ],
  ])('keeps the brief, the webhook URL and the secret out of every record of %s', async (_label, request, options) => {
    const { deps, records } = harness(options);
    await handleLeadRequest(request(), deps);
    expect([records.length, CANARIES.test(JSON.stringify(records))]).toEqual([2, false]);
  });

  /** REQ-0076 error: a rejection records only its error code, not which fields failed. */
  // @unit[lead-handler] @security[stored-data]
  it('records only the error code of a rejection, never the names of the invalid fields', async () => {
    const { deps, records } = harness();
    await handleLeadRequest(lead({ ...BRIEF, email: 'x', budget: 'y' }), deps);
    const text = JSON.stringify(records.at(-1));
    expect([records.at(-1)?.outcome, text.includes('email'), text.includes('budget')]).toEqual([
      'invalid_brief',
      false,
      false,
    ]);
  });
});

describe('lead-handler — logging never blocks or changes the answer (REQ-0078)', () => {
  // @unit[lead-handler]
  it('hands the push to waitUntil once, after the closing event is recorded', async () => {
    const { deps, waitUntil, records, logSink } = harness();
    let recordedWhenHandedOver = -1;
    waitUntil.mockImplementation((promise: Promise<unknown>) => {
      recordedWhenHandedOver = records.length;
      void promise.catch(() => undefined);
    });
    await handleLeadRequest(lead(), deps);
    expect([waitUntil.mock.calls.length, logSink.push.mock.calls.length, recordedWhenHandedOver]).toEqual([1, 1, 2]);
  });

  /** REQ-0078 happy: Loki unresolved, the 202 is returned without waiting for it. */
  // @unit[lead-handler]
  it('returns 202 without waiting for a Loki push that never settles', async () => {
    const { deps, logSink } = harness();
    logSink.push.mockImplementation(() => new Promise(() => undefined));
    const { response } = await handleLeadRequest(lead(), deps);
    expect(response.status).toBe(202);
  });

  /** REQ-0078 error: a Loki error never turns the acceptance into a 5xx. */
  // @unit[lead-handler]
  it('keeps the 202 a 202 when the Loki push fails', async () => {
    const { deps, logSink } = harness();
    logSink.push.mockImplementation(async () => {
      throw new Error('loki down');
    });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json()]).toEqual([202, { status: 'accepted' }]);
  });

  // @unit[lead-handler]
  it('keeps the 202 a 202 when recording an event throws', async () => {
    const { deps, logSink } = harness();
    logSink.record.mockImplementation(() => {
      throw new Error('stdout closed');
    });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json()]).toEqual([202, { status: 'accepted' }]);
  });

  // @unit[lead-handler]
  it('keeps an error answer unchanged when the Loki push fails', async () => {
    const { deps, logSink } = harness({ result: timedOut });
    logSink.push.mockImplementation(async () => {
      throw new Error('loki down');
    });
    const { response } = await handleLeadRequest(lead(), deps);
    expect([response.status, await response.json()]).toEqual([504, { error: 'delivery_timeout' }]);
  });
});
