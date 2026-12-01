// @unit[token-log-sink]
// Unit tests of token-log-sink (docs/design/token-issuer.md), written before the code.
// Requirements: REQ-0087, REQ-0133, REQ-0181, REQ-0198; fields of REQ-0183. ADR-0011.
// Interface token-logs (token-issuer -> grafana-loki) crosses the trust boundary:
// templates outbound-calls and stored-data. Loki, standard output, the clock, the
// deadline and the abort timer are all test doubles.
import { describe, expect, it, vi } from 'vitest';
import type { LokiSettings } from './issuer-config';
import { createTokenLogSink, type TokenLogRecord, type TokenLogSinkDeps } from './token-log-sink';

const LOKI: LokiSettings = {
  pushUrl: 'https://logs-prod-000.grafana.net/loki/api/v1/push',
  user: '123456',
  token: 'CANARY-LOKI-TOKEN-51d0',
};
const ID = '9b2f4c1e-0d6a-4f7e-9a51-3c2d8e7f6a10';

const START: TokenLogRecord = { event: 'tbo.voz_inicio.start', correlationId: ID };
const END: TokenLogRecord = {
  event: 'tbo.voz_inicio.end',
  correlationId: ID,
  outcome: 'issued',
  status: 200,
  elapsedMs: 250,
};
const ERROR: TokenLogRecord = {
  event: 'tbo.voz_inicio.error',
  correlationId: ID,
  outcome: 'provider_busy',
  status: 503,
  elapsedMs: 310,
};

function harness(overrides: Partial<TokenLogSinkDeps> = {}) {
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
  const deps: TokenLogSinkDeps = {
    loki: LOKI,
    destination: { write: (line: string) => void written.push(line) },
    fetch,
    now: () => clock.t,
    timeLeftMs: () => 8000,
    abortAfter,
    ...overrides,
  };
  const sink = createTokenLogSink(deps);
  const lines = () =>
    written
      .flatMap((chunk) => chunk.split('\n'))
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { sink, written, lines, fetch, abortAfter, signal };
}

describe('token-log-sink — the line (REQ-0181, REQ-0183)', () => {
  // @unit[token-log-sink] @security[stored-data]
  it('writes .start with exactly level, time, event, requirement, correlation_id and component', () => {
    const { sink, lines } = harness();
    sink.record(START);
    expect(Object.keys(lines()[0]).sort()).toEqual(
      ['component', 'correlation_id', 'event', 'level', 'requirement', 'time'].sort(),
    );
  });

  // @unit[token-log-sink]
  it('writes the literal values of REQ-0183 on every line: requirement, component and the request correlation_id', () => {
    const { sink, lines } = harness();
    sink.record(START);
    sink.record(END);
    sink.record(ERROR);
    const literal = { requirement: 'REQ-0183', component: 'token-issuer', correlation_id: ID };
    expect(lines()).toEqual([
      expect.objectContaining({ event: 'tbo.voz_inicio.start', ...literal }),
      expect.objectContaining({ event: 'tbo.voz_inicio.end', ...literal }),
      expect.objectContaining({ event: 'tbo.voz_inicio.error', ...literal }),
    ]);
  });

  // @unit[token-log-sink] @security[stored-data]
  it('writes .end with exactly the allowed fields, outcome issued, status 200 and elapsed_ms', () => {
    const { sink, lines } = harness();
    sink.record(END);
    const line = lines()[0];
    expect([Object.keys(line).sort(), line.outcome, line.status, line.elapsed_ms]).toEqual([
      ['component', 'correlation_id', 'elapsed_ms', 'event', 'level', 'outcome', 'requirement', 'status', 'time'],
      'issued',
      200,
      250,
    ]);
  });

  // @unit[token-log-sink]
  it('writes .error with the response error code as outcome, its status and elapsed_ms', () => {
    const { sink, lines } = harness();
    sink.record(ERROR);
    expect(lines()[0]).toMatchObject({
      event: 'tbo.voz_inicio.error',
      outcome: 'provider_busy',
      status: 503,
      elapsed_ms: 310,
    });
  });

  /** REQ-0181 happy: canary secrets and personal data smuggled into a record never reach a line. */
  // @unit[token-log-sink] @security[stored-data]
  it('builds each line from the typed shape, never by copying the record: canary data never appears', () => {
    const { sink, lines, written } = harness();
    const smuggled = {
      ...END,
      apiKey: 'CANARY-GEMINI-KEY-7f3a',
      token: 'CANARY-EPHEMERAL-TOKEN',
      email: 'canary.visitor@example.com',
      headers: { 'user-agent': 'CANARY-UA', 'x-forwarded-for': '203.0.113.77' },
      body: 'CANARY-BODY',
    } as TokenLogRecord;
    sink.record(smuggled);
    expect([lines().length, /CANARY|canary\.visitor|203\.0\.113\.77/.test(written.join(''))]).toEqual([1, false]);
  });

  /** REQ-0181 error: the error event carries no canary data either. */
  // @unit[token-log-sink] @security[stored-data]
  it('keeps canary data out of the error event of a provider failure', () => {
    const { sink, lines, written } = harness();
    const smuggled = { ...ERROR, upstreamMessage: 'API key CANARY-GEMINI-KEY-7f3a not valid' } as TokenLogRecord;
    sink.record(smuggled);
    expect([lines().length, written.join('').includes('CANARY')]).toEqual([1, false]);
  });
});

describe('token-log-sink — elapsed (range 0..10000 ms)', () => {
  // @unit[token-log-sink]
  it('writes elapsed_ms at the minimum, 0 ms', () => {
    const { sink, lines } = harness();
    sink.record({ ...END, elapsedMs: 0 });
    expect(lines()[0].elapsed_ms).toBe(0);
  });

  // @unit[token-log-sink]
  it('writes elapsed_ms at the maximum, 10000 ms', () => {
    const { sink, lines } = harness();
    sink.record({ ...END, elapsedMs: 10000 });
    expect(lines()[0].elapsed_ms).toBe(10000);
  });

  /**
   * Assumption: an elapsed time outside 0..10000 ms is rejected as a value: the event
   * is still written (logging never fails the request) but without elapsed_ms, never
   * with an out-of-range or clamped number.
   */
  // @unit[token-log-sink]
  it.each([-1, 10001])(
    'writes the event without elapsed_ms when elapsed is just outside the range (%d ms)',
    (elapsedMs) => {
      const { sink, lines } = harness();
      sink.record({ ...END, elapsedMs });
      const line = lines()[0];
      expect([line.event, 'elapsed_ms' in line]).toEqual(['tbo.voz_inicio.end', false]);
    },
  );
});

describe('token-log-sink — delivery to Loki (REQ-0133, REQ-0198)', () => {
  // @unit[token-log-sink]
  it('writes every line to standard output', () => {
    const { sink, lines } = harness();
    sink.record(START);
    sink.record(END);
    expect(lines().map((line) => line.event)).toEqual(['tbo.voz_inicio.start', 'tbo.voz_inicio.end']);
  });

  // @unit[token-log-sink]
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

  // @unit[token-log-sink]
  it('carries all the request lines, with their correlation_id, in the one push', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    sink.record(END);
    await sink.push();
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1].body)) as {
      streams: Array<{ values: Array<[string, string]> }>;
    };
    const pushed = body.streams.flatMap((stream) => stream.values.map(([, line]) => JSON.parse(line)));
    expect(pushed.map((line) => [line.event, line.correlation_id])).toEqual([
      ['tbo.voz_inicio.start', ID],
      ['tbo.voz_inicio.end', ID],
    ]);
  });

  // @unit[token-log-sink] @security[stored-data]
  it('authenticates with Basic Auth from LOKI_USER and LOKI_TOKEN', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    await sink.push();
    const headers = new Headers(fetch.mock.calls[0]?.[1].headers);
    expect(headers.get('Authorization')).toBe(`Basic ${Buffer.from(`${LOKI.user}:${LOKI.token}`).toString('base64')}`);
  });

  /** Unbounded label values multiply Loki streams: correlation_id stays in the line. */
  // @unit[token-log-sink] @security[outbound-calls]
  it('labels the stream with service and component only, never with correlation_id', async () => {
    const { sink, fetch } = harness();
    sink.record(START);
    await sink.push();
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1].body)) as { streams: Array<{ stream: unknown }> };
    expect(body.streams.map((stream) => stream.stream)).toEqual([
      { service: 'tbo-capture', component: 'token-issuer' },
    ]);
  });

  // @unit[token-log-sink] @security[stored-data]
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

  // @unit[token-log-sink]
  it('pushes nothing and still writes the lines when there are no Loki settings', async () => {
    const { sink, fetch, lines } = harness({ loki: null });
    sink.record(START);
    await sink.push();
    expect([lines().length, fetch.mock.calls.length]).toEqual([1, 0]);
  });

  // @unit[token-log-sink]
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
});

describe('token-log-sink — bound of the push, min(2000 ms, time left) (ADR-0011)', () => {
  // @unit[token-log-sink] @security[outbound-calls]
  it('bounds the push at 2000 ms when more time is left, and hands that signal to the fetch', async () => {
    const { sink, fetch, abortAfter, signal } = harness({ timeLeftMs: () => 8000 });
    sink.record(START);
    await sink.push();
    expect([abortAfter.mock.calls[0]?.[0], fetch.mock.calls[0]?.[1].signal === signal]).toEqual([2000, true]);
  });

  // @unit[token-log-sink] @security[outbound-calls]
  it('bounds the push at the time left when less than 2000 ms is left', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 1500 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(1500);
  });

  // @unit[token-log-sink]
  it('bounds the push at 2000 ms at the maximum time left, 10000 ms', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 10000 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(2000);
  });

  // @unit[token-log-sink]
  it('skips the push at the minimum time left, 0 ms, and still writes the line', async () => {
    const { sink, fetch, lines } = harness({ timeLeftMs: () => 0 });
    sink.record(START);
    await sink.push();
    expect([lines().length, fetch.mock.calls.length]).toEqual([1, 0]);
  });

  /** Assumption: a negative time left (deadline already passed) is treated as 0: no push. */
  // @unit[token-log-sink]
  it('skips the push when the time left is just below the range, -1 ms', async () => {
    const { sink, fetch, lines } = harness({ timeLeftMs: () => -1 });
    sink.record(START);
    await sink.push();
    expect([lines().length, fetch.mock.calls.length]).toEqual([1, 0]);
  });

  /** Assumption: a time left above 10000 ms is still bounded at 2000 ms. */
  // @unit[token-log-sink]
  it('still bounds the push at 2000 ms when the time left is just above the range, 10001 ms', async () => {
    const { sink, abortAfter } = harness({ timeLeftMs: () => 10001 });
    sink.record(START);
    await sink.push();
    expect(abortAfter.mock.calls[0]?.[0]).toBe(2000);
  });
});

describe('token-log-sink — fail-open (REQ-0087, REQ-0198)', () => {
  // @unit[token-log-sink] @security[outbound-calls]
  it('swallows a network failure of Loki and does not retry', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const { sink } = harness({ fetch: failing });
    sink.record(START);
    await expect(sink.push()).resolves.toBeDefined();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  // @unit[token-log-sink] @security[outbound-calls]
  it('swallows an error status of Loki and does not retry', async () => {
    const failing = vi.fn(async () => new Response('{"message":"ingestion rate limit"}', { status: 500 }));
    const { sink } = harness({ fetch: failing });
    sink.record(START);
    await expect(sink.push()).resolves.toBeDefined();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  // @unit[token-log-sink] @security[outbound-calls]
  it('ends the push when a hanging Loki is aborted at the bound', async () => {
    const controller = new AbortController();
    const hanging = vi.fn(
      (_input: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const { sink } = harness({ fetch: hanging, abortAfter: () => controller.signal });
    sink.record(START);
    const pushed = sink.push();
    controller.abort();
    await expect(pushed).resolves.toBeDefined();
  });

  /** "written to standard output by code only": the failure line names no URL, user or token. */
  // @unit[token-log-sink] @security[stored-data]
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
