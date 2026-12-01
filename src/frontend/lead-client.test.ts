// @unit[lead-client]
// Unit tests of lead-client (docs/design/frontend.md), written before the code.
// Requirements: REQ-0068 (202 is the only acceptance), REQ-0073, REQ-0129 (a timeout never claims
// the remote side gave up), REQ-0082, REQ-0143 (no retry inside), REQ-0130, REQ-0194 (the
// POST goes only to lead-submitter's /api/lead), REQ-0144 (the wait ends at 10 s at most, answer body
// included: an end-to-end ceiling, so the signal is set at 9500 ms with a 500 ms margin, client wait
// 0..9500 ms), REQ-0072 (5xx, network and timeout are failures), D12 (a 2xx other than 202 is failed).
// Interface lead-request: the body is exactly the nine keys (lead-submitter lead-brief-schema).
//
// Assumptions: the fetch, the 9500 ms signal (AbortSignal.timeout(9500) in production) and the clock
// are injected, so no network or real clock is used; a status outside 100..599 is never an acceptance.
import { describe, expect, it, vi } from 'vitest';
import { createLeadClient } from './lead-client';

const BRIEF = {
  name: 'Ana López',
  phone: '+52 55 1234 5678',
  company: 'Acme',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: 'quote',
  timeline: '1to3',
  industry: 'tech',
  message: 'Hola\nmundo',
} as const;

type FakeAnswer = { status: number; body?: unknown; text?: string; contentType?: string };
type FetchDouble = (url: string, init: RequestInit) => Promise<Response>;

function answer({ status, body, text, contentType = 'application/json' }: FakeAnswer): Response {
  const raw = text ?? (body === undefined ? '' : JSON.stringify(body));
  return {
    status,
    ok: status >= 200 && status <= 299,
    headers: new Headers({ 'content-type': contentType }),
    json: async () => JSON.parse(raw) as unknown,
    text: async () => raw,
  } as unknown as Response;
}

const timedOut = () => new DOMException('The operation timed out.', 'TimeoutError');
const acceptedFetch = async () => answer({ status: 202, body: { status: 'accepted' } });

function harness(options: { fetch?: FetchDouble; times?: number[] } = {}) {
  const controller = new AbortController();
  const times = [...(options.times ?? [1000, 1000])];
  const fetchDouble = vi.fn(options.fetch ?? acceptedFetch);
  const timeoutSignal = vi.fn(() => controller.signal);
  const now = vi.fn(() => (times.length > 1 ? (times.shift() as number) : (times[0] as number)));
  const client = createLeadClient({ fetch: fetchDouble as unknown as typeof fetch, timeoutSignal, now });
  return { client, fetchDouble, timeoutSignal, controller };
}

/** A fetch that never answers until its signal fires, then rejects as fetch does. */
function hangingFetch(): FetchDouble {
  return (_url, init) => {
    return new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? timedOut()));
    });
  };
}

/** A read of the answer's body that never ends until the signal fires, then rejects with its reason. */
function hangingRead(init: RequestInit): () => Promise<unknown> {
  return () => {
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });
  };
}

describe('lead-client — the request (REQ-0130, REQ-0194)', () => {
  // @unit[lead-client] @security[input-validation]
  it('POSTs once to /api/lead of its own origin, never to the webhook', async () => {
    const { client, fetchDouble } = harness();
    await client.send(BRIEF);
    const [url, init] = fetchDouble.mock.calls[0] ?? [];
    expect([fetchDouble.mock.calls.length, url, init?.method]).toEqual([1, '/api/lead', 'POST']);
  });

  // @unit[lead-client]
  it('sends Content-Type: application/json', async () => {
    const { client, fetchDouble } = harness();
    await client.send(BRIEF);
    const headers = new Headers(fetchDouble.mock.calls[0]?.[1]?.headers);
    expect(headers.get('content-type')).toBe('application/json');
  });

  // @unit[lead-client] @security[input-validation]
  it('sends a body of exactly the nine keys with their values', async () => {
    const { client, fetchDouble } = harness();
    await client.send(BRIEF);
    expect(JSON.parse(String(fetchDouble.mock.calls[0]?.[1]?.body))).toEqual(BRIEF);
  });

  // @unit[lead-client] @security[input-validation]
  it('sends nothing beyond the nine keys, even when the object it gets carries more', async () => {
    const { client, fetchDouble } = harness();
    await client.send({ ...BRIEF, secret: 'x', correlation_id: 'y' } as never);
    const sent = JSON.parse(String(fetchDouble.mock.calls[0]?.[1]?.body)) as object;
    expect(Object.keys(sent).sort()).toEqual(Object.keys(BRIEF).sort());
  });

  // @unit[lead-client]
  it('bounds the attempt with a 9500 ms signal handed to fetch (REQ-0144)', async () => {
    const { client, fetchDouble, timeoutSignal, controller } = harness();
    await client.send(BRIEF);
    const sameSignal = fetchDouble.mock.calls[0]?.[1]?.signal === controller.signal;
    expect([timeoutSignal.mock.calls[0], sameSignal]).toEqual([[9500], true]);
  });

  // @unit[lead-client]
  it('asks for a fresh 9500 ms signal on every attempt, never the previous one (REQ-0082 error)', async () => {
    const { client, timeoutSignal } = harness();
    await client.send(BRIEF);
    await client.send(BRIEF);
    expect(timeoutSignal.mock.calls).toEqual([[9500], [9500]]);
  });
});

describe('lead-client — classification of the answer', () => {
  // @unit[lead-client]
  it('classifies 202 as accepted, the only acceptance (REQ-0068 happy)', async () => {
    const { client } = harness();
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'accepted' });
  });

  /** D12 (assumed): a 2xx other than 202, which lead-submitter never sends, is failed. */
  // @unit[lead-client]
  it.each([200, 201, 204, 299])('classifies %i as failed with its status, not acceptance (D12)', async (status) => {
    const { client } = harness({ fetch: async () => answer({ status, body: { status: 'accepted' } }) });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'failed', status });
  });

  // @unit[lead-client] @security[input-validation]
  it('classifies 400 invalid_brief as rejected with the named fields (REQ-0068 error)', async () => {
    const body = { error: 'invalid_brief', fields: ['email', 'name'] };
    const { client } = harness({ fetch: async () => answer({ status: 400, body }) });
    const { outcome } = await client.send(BRIEF);
    const seen = outcome.kind === 'rejected' ? [outcome.kind, [...outcome.fields].sort()] : outcome;
    expect(seen).toEqual(['rejected', ['email', 'name']]);
  });

  // @unit[lead-client] @security[input-validation]
  it('keeps only the named fields that are keys of the catalog', async () => {
    const fields = ['email', '__proto__', '<script>alert(1)</script>', 'password', 'budget', 7];
    const body = { error: 'invalid_brief', fields };
    const { client } = harness({ fetch: async () => answer({ status: 400, body }) });
    const { outcome } = await client.send(BRIEF);
    expect(outcome.kind === 'rejected' ? [...outcome.fields].sort() : outcome).toEqual(['budget', 'email']);
  });

  // @unit[lead-client] @security[input-validation]
  it.each([
    ['a non-array fields', { error: 'invalid_brief', fields: 'email' }],
    ['no fields', { error: 'invalid_brief' }],
  ])('classifies 400 invalid_brief with %s as rejected with no fields', async (_label, body) => {
    const { client } = harness({ fetch: async () => answer({ status: 400, body }) });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'rejected', fields: [] });
  });

  // @unit[lead-client]
  it.each([
    [400, { error: 'invalid_request' }],
    [404, { error: 'not_found' }],
    [405, { error: 'method_not_allowed' }],
    [413, { error: 'body_too_large' }],
    [415, { error: 'unsupported_media_type' }],
    [499, {}],
  ])('classifies %i as rejected with no fields (any other 4xx except 429)', async (status, body) => {
    const { client } = harness({ fetch: async () => answer({ status, body }) });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'rejected', fields: [] });
  });

  // @unit[lead-client] @security[input-validation]
  it('classifies a 400 whose body is not JSON as rejected with no fields', async () => {
    const page = answer({ status: 400, text: '<html>bad</html>', contentType: 'text/html' });
    const { client } = harness({ fetch: async () => page });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'rejected', fields: [] });
  });

  // @unit[lead-client]
  it('classifies the WAF 429 as failed, not rejected (REQ-0072)', async () => {
    const tooMany = answer({ status: 429, text: 'Too Many Requests', contentType: 'text/plain' });
    const { client } = harness({ fetch: async () => tooMany });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'failed', status: 429 });
  });

  /** REQ-0073: 504 delivery_timeout is a failure with an uncertain receipt, not a refusal. */
  // @unit[lead-client]
  it.each([
    [500, { error: 'internal_error' }],
    [502, { error: 'delivery_failed' }],
    [503, { error: 'delivery_unavailable' }],
    [504, { error: 'delivery_timeout' }],
  ])('classifies %i as failed with its status (REQ-0072 happy, REQ-0073)', async (status, body) => {
    const { client } = harness({ fetch: async () => answer({ status, body }) });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'failed', status });
  });

  // @unit[lead-client]
  it.each([100, 302, 599])(
    'classifies the in-range status %i as failed with its status (http status 100..599)',
    async (status) => {
      const { client } = harness({ fetch: async () => answer({ status }) });
      expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'failed', status });
    },
  );

  /** Assumption: a status just outside 100..599 is never an acceptance nor a rejection; it is failed. */
  // @unit[lead-client]
  it.each([99, 600])('classifies the out-of-range status %i as failed (just outside)', async (status) => {
    const { client } = harness({ fetch: async () => answer({ status }) });
    expect((await client.send(BRIEF)).outcome.kind).toBe('failed');
  });
});

describe('lead-client — the 9500 ms wait (REQ-0144 10 s ceiling, client wait 0..9500 ms)', () => {
  // @unit[lead-client]
  it('classifies a fetch ended by the 9500 ms signal as timeout', async () => {
    const { client, controller } = harness({ fetch: hangingFetch() });
    const pending = client.send(BRIEF);
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    expect((await pending).outcome).toEqual({ kind: 'timeout' });
  });

  /** The signal covers the body too: an answer whose body never ends is still bounded. */
  // @unit[lead-client]
  it('classifies a timeout while the answer body is still being read as timeout', async () => {
    const slowBody: FetchDouble = async (_url, init) => {
      const response = {
        status: 400,
        ok: false,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: hangingRead(init),
        text: hangingRead(init),
      };
      return response as unknown as Response;
    };
    const { client, controller } = harness({ fetch: slowBody });
    const pending = client.send(BRIEF);
    await Promise.resolve();
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    expect((await pending).outcome).toEqual({ kind: 'timeout' });
  });

  // @unit[lead-client]
  it('classifies a fetch rejected for any other reason as network', async () => {
    const { client } = harness({ fetch: async () => Promise.reject(new TypeError('Failed to fetch')) });
    expect((await client.send(BRIEF)).outcome).toEqual({ kind: 'network' });
  });

  // @unit[lead-client]
  it('makes no retry inside: one fetch for a failed, a timeout or a network attempt (REQ-0082, REQ-0143)', async () => {
    const failing = harness({ fetch: async () => Promise.reject(new TypeError('Failed to fetch')) });
    await failing.client.send(BRIEF);
    const busy = harness({ fetch: async () => answer({ status: 503 }) });
    await busy.client.send(BRIEF);
    expect([failing.fetchDouble.mock.calls.length, busy.fetchDouble.mock.calls.length]).toEqual([1, 1]);
  });

  // @unit[lead-client]
  it('reports a client wait of 0 ms for an immediate answer (the minimum)', async () => {
    const { client } = harness({ times: [5000, 5000] });
    expect(await client.send(BRIEF)).toEqual({ outcome: { kind: 'accepted' }, clientWaitMs: 0 });
  });

  // @unit[lead-client]
  it('reports a client wait of 9500 ms for an answer at the bound (the maximum)', async () => {
    const { client } = harness({ times: [0, 9500] });
    expect((await client.send(BRIEF)).clientWaitMs).toBe(9500);
  });

  /** Just outside: once the bound fired, anything that arrives later is still timeout. */
  // @unit[lead-client]
  it('reports timeout, not the late answer, when the signal fired before the answer arrived', async () => {
    let resolveLate: (response: Response) => void = () => undefined;
    const late: FetchDouble = (_url, init) => {
      return new Promise<Response>((resolve, reject) => {
        resolveLate = resolve;
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    };
    const { client, controller } = harness({ fetch: late });
    const pending = client.send(BRIEF);
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    resolveLate(answer({ status: 202 }));
    expect((await pending).outcome).toEqual({ kind: 'timeout' });
  });

  /** REQ-0073: a timeout is reported as itself; the outcome never says the brief was not delivered. */
  // @unit[lead-client]
  it('reports a timeout as exactly {kind: "timeout"}, claiming nothing about the remote side', async () => {
    const { client, controller } = harness({ fetch: hangingFetch() });
    const pending = client.send(BRIEF);
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    expect(JSON.stringify((await pending).outcome)).toBe('{"kind":"timeout"}');
  });
});
