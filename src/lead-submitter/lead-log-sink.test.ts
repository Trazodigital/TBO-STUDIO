// @unit[lead-log-sink]
// Unit tests of lead-log-sink (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0071 (only observed failures, upstream status when observed), REQ-0076,
// REQ-0178 (no commercial data, personal data or secret in any event), REQ-0078 (a Loki
// failure never changes or delays the answer), REQ-0133, REQ-0204 (events go to Loki and
// never stand in for the commercial record); fields of REQ-0180. ADR-0014, D7.
// Interface lead-logs (lead-submitter -> grafana-loki) crosses the trust boundary:
// templates outbound-calls and stored-data. Loki, standard output, the clock, the time left
// before the deadline and the abort timer are all test doubles.
import { describe, expect, it, vi } from 'vitest';
import { createLeadLogSink, type LeadLogRecord, type LeadLogSinkDeps } from './lead-log-sink';
import type { LokiSettings } from './submitter-config';

const LOKI: LokiSettings = {
  pushUrl: 'https://logs-prod-000.grafana.net/loki/api/v1/push',
  user: '123456',
  token: 'CANARY-LOKI-TOKEN-8a2f',
};
const ID = '5d1e7a2c-3b4f-4e6a-9c8d-1f2e3a4b5c6d';

const START: LeadLogRecord = { event: 'tbo.envio.start', correlationId: ID };
const END: LeadLogRecord = {
  event: 'tbo.envio.end',
  correlationId: ID,
  outcome: 'accepted',
  status: 202,
  elapsedMs: 900,
};
const FAILED: LeadLogRecord = {
  event: 'tbo.envio.error',
  correlationId: ID,
  outcome: 'delivery_failed',
  status: 502,
  upstreamStatus: 500,
  elapsedMs: 1200,
};

function harness(overrides: Partial<LeadLogSinkDeps> = {}) {
  const written: string[] = [];
  const clock = { t: Date.UTC(2026, 10, 29, 12, 0, 0) };
  const fetch = vi.fn(async (input: string, init: RequestInit) => {
    void input;
    void init;
    return new Response(null, { status: 204 });
  });
  const signal = new AbortController().signal;
  const abortAfter = vi.fn((ms: number) => {
    void ms;
    return signal;
  });
  const deps: LeadLogSinkDeps = {
    loki: LOKI,
    destination: { write: (line: string) => void written.push(line) },
    fetch,
    now: () => clock.t,
    timeLeftMs: () => 8000,
    abortAfter,
    ...overrides,
  };
  const sink = createLeadLogSink(deps);
  const lines = () =>
    written
      .flatMap((chunk) => chunk.split('\n'))
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { sink, written, lines, fetch, abortAfter, signal, clock };
}

describe('lead-log-sink — the line (REQ-0180 fields, REQ-0076, REQ-0178)', () => {
  // @unit[lead-log-sink] @security[stored-data]
  it('writes .start with exactly level, time, event, requirement, correlation_id and component', () => {
    const { sink, lines } = harness();
    sink.record(START);
    expect(Object.keys(lines()[0]).sort()).toEqual([
      'component',
      'correlation_id',
      'event',
      'level',
      'requirement',
      'time',
    ]);
  });

  // @unit[lead-log-sink]
  it('writes the literal values on every line: requirement REQ-0180, component lead-submitter, the request correlation_id', () => {
    const { sink, lines } = harness();
    sink.record(START);
    expect(lines()[0]).toMatchObject({
      event: 'tbo.envio.start',
      requirement: 'REQ-0180',
      component: 'lead-submitter',
      correlation_id: ID,
    });
  });

  // @unit[lead-log-sink] @security[stored-data]
  it('writes .end with exactly the allowed fields, outcome accepted, status 202 and elapsed_ms', () => {
    const { sink, lines } = harness();
    sink.record(END);
    const line = lines()[0];
    expect([Object.keys(line).sort(), line.outcome, line.status, line.elapsed_ms]).toEqual([
      ['component', 'correlation_id', 'elapsed_ms', 'event', 'level', 'outcome', 'requirement', 'status', 'time'],
      'accepted',
      202,
      900,
    ]);
  });

  // @unit[lead-log-sink]
  it('writes .error with the response error code as outcome, its status and elapsed_ms', () => {
    const { sink, lines } = harness();
    sink.record({
      event: 'tbo.envio.error',
      correlationId: ID,
      outcome: 'delivery_timeout',
      status: 504,
      elapsedMs: 8010,
    });
    expect(lines()[0]).toMatchObject({
      event: 'tbo.envio.error',
      outcome: 'delivery_timeout',
      status: 504,
      elapsed_ms: 8010,
    });
  });
});

describe('lead-log-sink — upstream_status, only when observed (REQ-0071)', () => {
  // @unit[lead-log-sink]
  it('writes upstream_status on delivery_failed when the webhook answered with a status', () => {
    const { sink, lines } = harness();
    sink.record(FAILED);
    expect(lines()[0].upstream_status).toBe(500);
  });

  /** REQ-0071 error: a network failure observed no HTTP answer, so none is written. */
  // @unit[lead-log-sink]
  it('writes no upstream_status on delivery_failed when no HTTP answer was observed (null)', () => {
    const { sink, lines } = harness();
    sink.record({ ...FAILED, upstreamStatus: null });
    const line = lines()[0];
    expect([line.outcome, 'upstream_status' in line]).toEqual(['delivery_failed', false]);
  });

  // @unit[lead-log-sink]
  it.each([
    ['delivery_timeout', 504],
    ['invalid_brief', 400],
    ['delivery_unavailable', 503],
  ])('writes no upstream_status on %s, even when one is given', (outcome, status) => {
    const { sink, lines } = harness();
    sink.record({ ...FAILED, outcome, status, upstreamStatus: 500 });
    const line = lines()[0];
    expect([line.outcome, 'upstream_status' in line]).toEqual([outcome, false]);
  });

  // @unit[lead-log-sink]
  it('writes no upstream_status on .end', () => {
    const { sink, lines } = harness();
    sink.record({ ...END, upstreamStatus: 200 });
    const line = lines()[0];
    expect([line.event, 'upstream_status' in line]).toEqual(['tbo.envio.end', false]);
  });
});

describe('lead-log-sink — no commercial data, personal data or secret (REQ-0076, REQ-0178, REQ-0204)', () => {
  const canaries = /CANARY|canary\.visitor|203\.0\.113\.77|script\.google\.com/;

  /** REQ-0076, REQ-0178 happy: canary data smuggled into a record never reaches a line. */
  // @unit[lead-log-sink] @security[stored-data]
  it('builds each line from the typed shape, never by copying the record: canary data never appears', () => {
    const { sink, lines, written } = harness();
    const smuggled = {
      ...END,
      name: 'CANARY-NAME',
      email: 'canary.visitor@example.com',
      phone: '+52 55 CANARY',
      message: 'CANARY-MESSAGE',
      brief: { company: 'CANARY-COMPANY' },
      webhookUrl: 'https://script.google.com/macros/s/CANARY/exec',
      secret: 'CANARY-WEBHOOK-SECRET',
      headers: { 'user-agent': 'CANARY-UA', 'x-forwarded-for': '203.0.113.77' },
      body: 'CANARY-BODY',
    } as LeadLogRecord;
    sink.record(smuggled);
    expect([lines().length, canaries.test(written.join(''))]).toEqual([1, false]);
  });

  /** REQ-0076 error: the rejection event carries no email or message, nor which fields failed. */
  // @unit[lead-log-sink] @security[stored-data]
  it('keeps the rejection event free of the email, the message and the names of the invalid fields', () => {
    const { sink, lines, written } = harness();
    const smuggled = {
      event: 'tbo.envio.error',
      correlationId: ID,
      outcome: 'invalid_brief',
      status: 400,
      elapsedMs: 3,
      fields: ['email', 'message'],
      email: 'canary.visitor@example.com',
      message: 'CANARY-MESSAGE',
    } as LeadLogRecord;
    sink.record(smuggled);
    const line = lines()[0];
    expect([
      line.outcome,
      'fields' in line,
      canaries.test(written.join('')),
      written.join('').includes('"email"'),
    ]).toEqual(['invalid_brief', false, false, false]);
  });

  /** REQ-0178 error: a provider failure's event carries no upstream body, message, URL or secret. */
  // @unit[lead-log-sink] @security[stored-data]
  it('keeps the error event of a delivery failure free of the upstream message, the URL and the secret', () => {
    const { sink, lines, written } = harness();
    const smuggled = {
      ...FAILED,
      upstreamBody: '{"error":"bad secret CANARY-WEBHOOK-SECRET"}',
      error: new Error('POST https://script.google.com/macros/s/CANARY/exec failed'),
    } as LeadLogRecord;
    sink.record(smuggled);
    expect([lines().length, canaries.test(written.join(''))]).toEqual([1, false]);
  });
});

describe('lead-log-sink — elapsed (range 0..12000 ms, D7)', () => {
  // @unit[lead-log-sink]
  it('writes elapsed_ms at the minimum, 0 ms', () => {
    const { sink, lines } = harness();
    sink.record({ ...END, elapsedMs: 0 });
    expect(lines()[0].elapsed_ms).toBe(0);
  });

  // @unit[lead-log-sink]
  it('writes elapsed_ms at the maximum, 12000 ms', () => {
    const { sink, lines } = harness();
    sink.record({ ...END, elapsedMs: 12000 });
    expect(lines()[0].elapsed_ms).toBe(12000);
  });

  /**
   * Assumption (as token-issuer's sink): an elapsed time outside 0..12000 ms is rejected as
   * a value — the event is still written, logging never fails the request, but without
   * elapsed_ms, never with an out-of-range or clamped number.
   */
  // @unit[lead-log-sink]
  it.each([-1, 12001])(
    'writes the event without elapsed_ms when elapsed is just outside the range (%d ms)',
    (elapsedMs) => {
      const { sink, lines } = harness();
      sink.record({ ...END, elapsedMs });
      const line = lines()[0];
      expect([line.event, 'elapsed_ms' in line]).toEqual(['tbo.envio.end', false]);
    },
  );
});

describe('lead-log-sink — delivery to Loki (REQ-0133)', () => {
  // @unit[lead-log-sink]
  it('writes every line to standard output', () => {
    const { sink, lines } = harness();
    sink.record(START);
    sink.record(END);
    expect(lines().map((line) => line.event)).toEqual(['tbo.envio.start', 'tbo.envio.end']);
  });

  // @unit[lead-log-sink]
  it('sends the lines of the request in one POST to the configured LOKI_PUSH_URL', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    sink.record(END);
    await sink.push();
    expect([fetch.mock.calls.length, fetch.mock.calls[0]?.[0], fetch.mock.calls[0]?.[1].method]).toEqual([
      1,
      LOKI.pushUrl,
      'POST',
    ]);
  });

  // @unit[lead-log-sink]
  it('carries all the request lines, with their correlation_id, in the one push', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    sink.record(FAILED);
    await sink.push();
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1].body)) as {
      streams: Array<{ values: Array<[string, string]> }>;
    };
    const pushed = body.streams.flatMap((stream) => stream.values.map(([, line]) => JSON.parse(line)));
    expect(pushed.map((line) => [line.event, line.correlation_id])).toEqual([
      ['tbo.envio.start', ID],
      ['tbo.envio.error', ID],
    ]);
  });

  // @unit[lead-log-sink] @security[stored-data]
  it('authenticates with Basic Auth from LOKI_USER and LOKI_TOKEN', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    await sink.push();
    const headers = new Headers(fetch.mock.calls[0]?.[1].headers);
    expect(headers.get('Authorization')).toBe(`Basic ${Buffer.from(`${LOKI.user}:${LOKI.token}`).toString('base64')}`);
  });

  /** Unbounded label values multiply Loki streams: correlation_id stays in the line. */
  // @unit[lead-log-sink] @security[outbound-calls]
  it('labels the stream with service tbo-capture and component lead-submitter only, never correlation_id', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    await sink.push();
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1].body)) as { streams: Array<{ stream: unknown }> };
    expect(body.streams.map((stream) => stream.stream)).toEqual([
      { service: 'tbo-capture', component: 'lead-submitter' },
    ]);
  });

  // @unit[lead-log-sink] @security[stored-data]
  it('never puts the Loki token in the pushed body or in a line', async () => {
    const { sink, fetch, written } = harness();
    sink.record(START);
    await sink.push();
    const body = String(fetch.mock.calls[0]?.[1].body);
    expect([body.length > 0, body.includes(LOKI.token), written.join('').includes(LOKI.token)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  // @unit[lead-log-sink]
  it('pushes nothing and still writes the lines when there are no Loki settings', async () => {
    const { sink, fetch, lines } = harness({ loki: null });
    sink.record(START);
    await sink.push();
    expect([lines().length, fetch.mock.calls.length]).toEqual([1, 0]);
  });
});

describe('lead-log-sink — bound of the push, min(2000 ms, time left) (ADR-0014, range 0..12000 ms)', () => {
  // @unit[lead-log-sink] @security[outbound-calls]
  it('bounds the push at 2000 ms when more time is left, and hands that signal to the fetch', async () => {
    const { sink, fetch, abortAfter, signal } = harness({ timeLeftMs: () => 8000 });
    sink.record(START);
    await sink.push();
    expect([abortAfter.mock.calls[0]?.[0], fetch.mock.calls[0]?.[1].signal === signal]).toEqual([2000, true]);
  });

  // @unit[lead-log-sink] @security[outbound-calls]
  it('bounds the push at the time left when less than 2000 ms is left', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 1500 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(1500);
  });

  // @unit[lead-log-sink]
  it('bounds the push at 2000 ms at the maximum time left, 12000 ms', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 12000 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(2000);
  });

  // @unit[lead-log-sink]
  it('skips the push at the minimum time left, 0 ms, still writes the line, and reports a push wait of 0', async () => {
    const { sink, fetch, lines } = harness({ timeLeftMs: () => 0 });
    sink.record(START);
    const result = await sink.push();
    expect([lines().length, fetch.mock.calls.length, result]).toEqual([1, 0, { pushWaitMs: 0 }]);
  });

  /** Assumption: a negative time left (deadline already passed) is treated as 0: no push. */
  // @unit[lead-log-sink]
  it('skips the push when the time left is just below the range, -1 ms', async () => {
    const { sink, fetch, lines } = harness({ timeLeftMs: () => -1 });
    sink.record(START);
    await sink.push();
    expect([lines().length, fetch.mock.calls.length]).toEqual([1, 0]);
  });

  /** Assumption: a time left above 12000 ms is still bounded at 2000 ms. */
  // @unit[lead-log-sink]
  it('still bounds the push at 2000 ms when the time left is just above the range, 12001 ms', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 12001 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(2000);
  });
});

describe('lead-log-sink — push wait (range 0..2000 ms)', () => {
  // @unit[lead-log-sink]
  it('reports the push wait measured on its clock', async () => {
    const clock = { t: Date.UTC(2026, 10, 29, 12, 0, 0) };
    const slowFetch = vi.fn(async () => {
      clock.t += 120;
      return new Response(null, { status: 204 });
    });
    const { sink } = harness({ fetch: slowFetch, now: () => clock.t });
    sink.record(START);
    expect(await sink.push()).toEqual({ pushWaitMs: 120 });
  });

  // @unit[lead-log-sink] @security[outbound-calls]
  it('ends a hanging push at the bound and reports the maximum wait, 2000 ms', async () => {
    const clock = { t: Date.UTC(2026, 10, 29, 12, 0, 0) };
    const controller = new AbortController();
    const hanging = vi.fn(
      (_input: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'TimeoutError')));
        }),
    );
    const { sink } = harness({ fetch: hanging, now: () => clock.t, abortAfter: () => controller.signal });
    sink.record(START);
    const pushed = sink.push();
    await vi.waitFor(() => expect(hanging).toHaveBeenCalledTimes(1));
    clock.t += 2000;
    controller.abort();
    expect(await pushed).toEqual({ pushWaitMs: 2000 });
  });
});

describe('lead-log-sink — fail-open (REQ-0078)', () => {
  // @unit[lead-log-sink] @security[outbound-calls]
  it('swallows a network failure of Loki and does not retry', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const { sink } = harness({ fetch: failing });
    sink.record(START);
    await expect(sink.push()).resolves.toBeDefined();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  // @unit[lead-log-sink] @security[outbound-calls]
  it('swallows an error status of Loki and does not retry', async () => {
    const failing = vi.fn(async () => new Response('{"message":"ingestion rate limit"}', { status: 500 }));
    const { sink } = harness({ fetch: failing });
    sink.record(START);
    await expect(sink.push()).resolves.toBeDefined();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  /** "written to standard output by code only": the failure line names no URL, user or token. */
  // @unit[lead-log-sink] @security[stored-data]
  it('reports a Loki failure on standard output without the Loki URL, user or token', async () => {
    const failing = vi.fn(async () => new Response(`denied for ${LOKI.user}`, { status: 401 }));
    const { sink, written } = harness({ fetch: failing });
    sink.record(START);
    await sink.push();
    const output = written.join('');
    expect([
      written.length > 1,
      output.includes(LOKI.token),
      output.includes(LOKI.pushUrl),
      output.includes(`for ${LOKI.user}`),
    ]).toEqual([true, false, false, false]);
  });
});
