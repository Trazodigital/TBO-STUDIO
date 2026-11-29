// @unit[lead-webhook-client]
// Unit tests of lead-webhook-client (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0071 (only failures actually observed), REQ-0074, REQ-0146, REQ-0164
// (a 2xx is receipt, a failure never is), REQ-0079 (the wait ends within 10 s; 8000 ms here,
// no remote cancellation claimed), REQ-0080 (a 5xx is an HTTP return, a lapsed wait a local
// timeout), REQ-0147, REQ-0196 (the configured destination). ADR-0005, ADR-0006, ADR-0007,
// ADR-0013, D4.
// Interface validated-delivery (lead-submitter -> lead-webhook) leaves the product:
// templates outbound-calls and stored-data.
//
// Assumption: only what leaves the unit is a double — the fetch to the webhook, the
// 8000 ms abort signal (AbortSignal.timeout in production) and the clock.
// cell-text-neutralizer and receipt-classifier, pure units of the same component, run for real.
import { describe, expect, it, vi } from 'vitest';
import type { LeadBrief } from './lead-brief-schema';
import { createLeadWebhookClient } from './lead-webhook-client';

const WEBHOOK = 'https://script.google.com/macros/s/example-deployment-id-not-real/exec';
const ECHO = 'https://script.googleusercontent.com/macros/echo?user_content_key=abc&lib=xyz';
const SECRET = 'CANARY-WEBHOOK-SECRET-3c9e';
const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);

const BRIEF: LeadBrief = {
  name: 'Ana López',
  phone: '+52 55 1234 5678',
  company: '=HYPERLINK("https://evil.example","Acme")',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: '10to20k',
  timeline: '1to3',
  industry: 'retail',
  message: '-first line\n=second line',
};

const timeoutReason = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');

type Step = Response | Error | ((input: string, init: RequestInit) => Promise<Response>);

function harness(...steps: Step[]) {
  const clock = { t: T0 };
  const controller = new AbortController();
  const queue = [...steps];
  const fetch = vi.fn(async (input: string, init: RequestInit): Promise<Response> => {
    const next = queue.shift();
    if (next === undefined) throw new Error('no more scripted answers');
    if (next instanceof Error) throw next;
    if (typeof next === 'function') return next(input, init);
    return next;
  });
  const abortAfter = vi.fn((ms: number) => {
    void ms;
    return controller.signal;
  });
  const client = createLeadWebhookClient({ fetch, abortAfter, now: () => clock.t });
  const deliver = () => client.deliver(BRIEF, new URL(WEBHOOK), SECRET);
  const call = (index: number) => {
    const [input, init] = fetch.mock.calls[index] ?? [];
    return { url: String(input), init: init ?? {} };
  };
  return { deliver, fetch, abortAfter, controller, clock, call };
}

const redirect = (status: number, location?: string) =>
  new Response(null, { status, headers: location === undefined ? {} : { Location: location } });

const answer = (status: number, body: string | null = null, contentType: string | null = 'application/json') =>
  new Response(body, { status, headers: contentType === null ? {} : { 'Content-Type': contentType } });

/** A fetch that never answers until its signal fires. */
const hang = (_input: string, init: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    const signal = init.signal as AbortSignal;
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason));
  });

describe('lead-webhook-client — the one request (REQ-0147, REQ-0196, ADR-0013)', () => {
  // @unit[lead-webhook-client]
  it('posts once to the configured webhook URL', async () => {
    const h = harness(answer(200));
    await h.deliver();
    expect([h.fetch.mock.calls.length, h.call(0).url, h.call(0).init.method]).toEqual([1, WEBHOOK, 'POST']);
  });

  // @unit[lead-webhook-client]
  it('sends the body as Content-Type application/json', async () => {
    const h = harness(answer(200));
    await h.deliver();
    expect(new Headers(h.call(0).init.headers).get('content-type')).toMatch(/^application\/json/);
  });

  /** ADR-0007: every one of the nine values goes through cell-text-neutralizer. */
  // @unit[lead-webhook-client] @security[input-validation]
  it('sends the nine values neutralized against formula injection, plus the secret', async () => {
    const h = harness(answer(200));
    await h.deliver();
    expect(JSON.parse(String(h.call(0).init.body))).toEqual({
      name: 'Ana López',
      phone: "'+52 55 1234 5678",
      company: `'=HYPERLINK("https://evil.example","Acme")`,
      email: 'ana@example.com',
      projectType: 'landing',
      budget: '10to20k',
      timeline: '1to3',
      industry: 'retail',
      message: "'-first line\n=second line",
      secret: SECRET,
    });
  });

  /** Threat validated-delivery I: the secret travels in the JSON body, never in the URL or a header. */
  // @unit[lead-webhook-client] @security[stored-data]
  it('puts the secret in the body only, never in the URL or a header, also after a redirect', async () => {
    const h = harness(redirect(302, ECHO), answer(200));
    await h.deliver();
    const calls = [h.call(0), h.call(1)];
    const outside = calls
      .map(({ url, init }) => url + JSON.stringify([...new Headers(init.headers).entries()]))
      .join('');
    expect([JSON.parse(String(calls[0].init.body)).secret, outside.includes(SECRET)]).toEqual([SECRET, false]);
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('follows redirects by hand (redirect: manual) on every call', async () => {
    const h = harness(redirect(302, ECHO), answer(200));
    await h.deliver();
    expect([h.call(0).init.redirect, h.call(1).init.redirect]).toEqual(['manual', 'manual']);
  });
});

describe('lead-webhook-client — outcome (REQ-0074, REQ-0146, REQ-0164, REQ-0080, REQ-0071)', () => {
  // @unit[lead-webhook-client]
  it('reports received for a 2xx with an empty body (REQ-0074, REQ-0164 happy)', async () => {
    const h = harness(answer(200, null, null));
    expect((await h.deliver()).outcome).toEqual({ kind: 'received' });
  });

  // @unit[lead-webhook-client]
  it('reports received for the Apps Script path: a 302 to the echo host, then a JSON success', async () => {
    const h = harness(redirect(302, ECHO), answer(200, '{"ok":true}'));
    expect(await h.deliver()).toMatchObject({ outcome: { kind: 'received' }, redirectsFollowed: 1 });
  });

  /** REQ-0080 happy, REQ-0146 error: a 5xx is an HTTP return, a delivery failure with its status. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it.each([500, 502, 503])('reports failed with upstream_status %d for a 5xx', async (status) => {
    const h = harness(answer(status, '{"error":"x"}'));
    expect((await h.deliver()).outcome).toEqual({ kind: 'failed', upstream_status: status });
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports the final status, after a redirect, when the final answer fails', async () => {
    const h = harness(redirect(302, ECHO), answer(503));
    expect((await h.deliver()).outcome).toEqual({ kind: 'failed', upstream_status: 503 });
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports failed with status 200 for a 2xx text/html page (ADR-0005)', async () => {
    const h = harness(answer(200, '<html>Authorization needed</html>', 'text/html; charset=utf-8'));
    expect((await h.deliver()).outcome).toEqual({ kind: 'failed', upstream_status: 200 });
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports failed with status 200 for a 2xx JSON error (ADR-0005, D5)', async () => {
    const h = harness(answer(200, '{"ok":false,"error":"bad secret"}'));
    expect((await h.deliver()).outcome).toEqual({ kind: 'failed', upstream_status: 200 });
  });

  /** REQ-0071 error: no HTTP answer was observed, so none is invented. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it.each([
    ['a network failure', new TypeError('fetch failed')],
    ['a TLS failure', Object.assign(new TypeError('fetch failed'), { cause: new Error('CERT_HAS_EXPIRED') })],
  ])('reports failed with upstream_status null for %s', async (_label, error) => {
    const h = harness(error);
    expect((await h.deliver()).outcome).toEqual({ kind: 'failed', upstream_status: null });
  });

  /** Budget: 1 call per submission, no retry. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it.each([
    ['a 5xx', () => answer(500)],
    ['a network failure', () => new TypeError('fetch failed')],
    ['a text/html page', () => answer(200, '<html></html>', 'text/html')],
  ])('never retries after %s: exactly one call', async (_label, step) => {
    const h = harness(step(), answer(200), answer(200));
    const result = await h.deliver();
    expect([result.outcome.kind, h.fetch.mock.calls.length]).toEqual(['failed', 1]);
  });

  /** Threat validated-delivery I: nothing of the upstream answer is copied into the outcome. */
  // @unit[lead-webhook-client] @security[stored-data]
  it('copies no upstream body, header or message into the result', async () => {
    const leaky = new Response(`{"error":"bad secret ${SECRET} for ${WEBHOOK}"}`, {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'X-Debug': SECRET },
    });
    const h = harness(leaky);
    const result = await h.deliver();
    const text = JSON.stringify(result);
    expect([result.outcome, text.includes(SECRET), text.includes('script.google.com')]).toEqual([
      { kind: 'failed', upstream_status: 500 },
      false,
      false,
    ]);
  });

  // @unit[lead-webhook-client] @security[stored-data]
  it('copies no error message of a network failure into the result', async () => {
    const h = harness(new TypeError(`connect ECONNREFUSED ${WEBHOOK}?secret=${SECRET}`));
    const result = await h.deliver();
    expect([result.outcome, JSON.stringify(result).includes(SECRET)]).toEqual([
      { kind: 'failed', upstream_status: null },
      false,
    ]);
  });
});

describe('lead-webhook-client — one 8000 ms signal over the whole chain (REQ-0079, REQ-0080, ADR-0006)', () => {
  // @unit[lead-webhook-client] @security[outbound-calls]
  it('creates one abort signal of 8000 ms per delivery', async () => {
    const h = harness(redirect(302, ECHO), answer(200));
    await h.deliver();
    expect(h.abortAfter.mock.calls).toEqual([[8000]]);
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('hands that same signal to the POST and to every redirect', async () => {
    const h = harness(redirect(302, ECHO), redirect(307, WEBHOOK), answer(200));
    await h.deliver();
    const signal = h.controller.signal;
    expect([0, 1, 2].map((i) => h.call(i).init.signal === signal)).toEqual([true, true, true]);
  });

  /** REQ-0079 happy, REQ-0080 error: the signal fired, a local timeout, never read as an HTTP answer. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports timeout, with no HTTP status, when the webhook does not answer within 8000 ms (maximum wait)', async () => {
    const h = harness(hang);
    const pending = h.deliver();
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1));
    h.clock.t += 8000;
    h.controller.abort(timeoutReason());
    expect(await pending).toEqual({ outcome: { kind: 'timeout' }, upstreamWaitMs: 8000, redirectsFollowed: 0 });
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports timeout when the signal fires while a redirect is pending', async () => {
    const h = harness(redirect(302, ECHO), hang);
    const pending = h.deliver();
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(2));
    h.controller.abort(timeoutReason());
    expect((await pending).outcome).toEqual({ kind: 'timeout' });
  });

  /** ADR-0006: the signal also covers the reading of the answer. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports timeout when the signal fires while the answer body is still being read', async () => {
    const slowBody = (signal: AbortSignal) =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          signal.addEventListener('abort', () => controller.error(signal.reason));
        },
      });
    const h = harness(
      async (_input, init) =>
        new Response(slowBody(init.signal as AbortSignal), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const pending = h.deliver();
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1));
    h.controller.abort(timeoutReason());
    expect((await pending).outcome).toEqual({ kind: 'timeout' });
  });

  /**
   * Just outside the range (8001 ms). Assumption: once the 8000 ms signal has fired, the
   * outcome is timeout whatever arrives after it — an answer seen past the bound is never a receipt.
   */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports timeout, not received, for an answer that arrives at 8001 ms, after the signal fired', async () => {
    const h = harness(async () => {
      h.clock.t += 8001;
      h.controller.abort(timeoutReason());
      return answer(200);
    });
    expect((await h.deliver()).outcome).toEqual({ kind: 'timeout' });
  });

  // @unit[lead-webhook-client]
  it('reports the upstream wait measured on its clock', async () => {
    const h = harness(async () => {
      h.clock.t += 250;
      return answer(200);
    });
    expect((await h.deliver()).upstreamWaitMs).toBe(250);
  });

  // @unit[lead-webhook-client]
  it('reports an upstream wait of 0 ms (minimum) for an immediate answer', async () => {
    const h = harness(answer(200));
    expect((await h.deliver()).upstreamWaitMs).toBe(0);
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('makes one call only, no retry, after a timeout', async () => {
    const h = harness(hang, answer(200));
    const pending = h.deliver();
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1));
    h.controller.abort(timeoutReason());
    const result = await pending;
    expect([result.outcome, h.fetch.mock.calls.length]).toEqual([{ kind: 'timeout' }, 1]);
  });
});

describe('lead-webhook-client — redirects (https only, at most 3, D4)', () => {
  // @unit[lead-webhook-client]
  it('follows no redirect for a direct answer (minimum, 0)', async () => {
    const h = harness(answer(200));
    expect((await h.deliver()).redirectsFollowed).toBe(0);
  });

  /** Apps Script expects a GET without body after its 302. */
  // @unit[lead-webhook-client]
  it.each([301, 302, 303])('follows a %d with a GET without body to its Location', async (status) => {
    const h = harness(redirect(status, ECHO), answer(200));
    await h.deliver();
    expect([h.call(1).url, h.call(1).init.method, h.call(1).init.body ?? null]).toEqual([ECHO, 'GET', null]);
  });

  // @unit[lead-webhook-client]
  it.each([307, 308])('repeats the POST with the same body on a %d', async (status) => {
    const h = harness(redirect(status, ECHO), answer(200));
    await h.deliver();
    expect([h.call(1).url, h.call(1).init.method, h.call(1).init.body]).toEqual([ECHO, 'POST', h.call(0).init.body]);
  });

  // @unit[lead-webhook-client]
  it('resolves a relative Location against the current URL', async () => {
    const h = harness(redirect(302, '/macros/echo?user_content_key=abc'), answer(200));
    await h.deliver();
    expect(h.call(1).url).toBe('https://script.google.com/macros/echo?user_content_key=abc');
  });

  // @unit[lead-webhook-client]
  it('follows the maximum, 3 redirects, and reports received', async () => {
    const h = harness(redirect(302, ECHO), redirect(302, ECHO), redirect(302, ECHO), answer(200));
    expect(await h.deliver()).toMatchObject({ outcome: { kind: 'received' }, redirectsFollowed: 3 });
  });

  /** Just outside the range: a fourth redirect is never followed. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports failed with that 3xx status at a fourth redirect, and never follows it', async () => {
    const h = harness(redirect(302, ECHO), redirect(302, ECHO), redirect(302, ECHO), redirect(307, ECHO), answer(200));
    const result = await h.deliver();
    expect([result.outcome, h.fetch.mock.calls.length]).toEqual([{ kind: 'failed', upstream_status: 307 }, 4]);
  });

  /** Threat validated-delivery T: never downgraded to http://. */
  // @unit[lead-webhook-client] @security[outbound-calls]
  it.each([
    ['http', 'http://script.googleusercontent.com/macros/echo?x=1'],
    ['http written with one slash', 'http:/script.googleusercontent.com/echo'],
    ['ftp', 'ftp://script.googleusercontent.com/echo'],
    ['javascript', 'javascript:alert(1)'],
  ])('reports failed with the 3xx status, and follows nothing, for a Location over %s', async (_label, location) => {
    const h = harness(redirect(302, location), answer(200));
    const result = await h.deliver();
    expect([result.outcome, h.fetch.mock.calls.length]).toEqual([{ kind: 'failed', upstream_status: 302 }, 1]);
  });

  // @unit[lead-webhook-client] @security[outbound-calls]
  it('reports failed with the 3xx status for a redirect without Location', async () => {
    const h = harness(redirect(302), answer(200));
    const result = await h.deliver();
    expect([result.outcome, h.fetch.mock.calls.length]).toEqual([{ kind: 'failed', upstream_status: 302 }, 1]);
  });

  /** D4: the host of the redirect is not pinned. */
  // @unit[lead-webhook-client]
  it('follows an https redirect to any host', async () => {
    const h = harness(redirect(302, 'https://other-host.example.test/receipt'), answer(200));
    expect((await h.deliver()).outcome).toEqual({ kind: 'received' });
  });
});
