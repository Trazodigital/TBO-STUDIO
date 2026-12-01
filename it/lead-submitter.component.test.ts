/**
 * Component test of lead-submitter.
 *
 * @component[lead-submitter]
 *
 * Through its own interfaces only: `lead-request` in (a POST to the default export of the
 * composition root src/api/lead.ts, as the browser sends it), `validated-delivery` out (the fake
 * lead webhook: an in-memory Apps Script Web App behind the global fetch, answering a receipt through
 * one 302 as Apps Script does), `lead-logs` out (the in-memory log sink: an in-memory Loki push
 * endpoint, and the lines written to standard output). See it/support/world.ts.
 *
 * Each test covers an interaction once; the rules the unit tests already show (the guard's limits,
 * each schema rule, each receipt case of ADR-0005, the response table) are not repeated.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - Branch A of envio (an invalid payload) cannot be produced through the real frontend, which
 *   validates with the same field-catalog; it is the server's half of that branch, a client that
 *   skips the browser's validation, so it is shown here at lead-request.
 * - REQ-0078 and REQ-0079 are measured here, on the component that holds the behaviour.
 *   REQ-0078 counts each failing or indefinitely pending Loki run whose answer differs from the run
 *   with Loki available, or that does not answer within 5 s. REQ-0079 is the wall-clock time, in s,
 *   from the request to the answer while the webhook never answers (the wait the function bounds),
 *   reported at 0.01 s, the instrument's resolution.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BRIEF,
  WEBHOOK_ECHO_URL,
  WEBHOOK_SECRET,
  WEBHOOK_URL,
  countAlterations,
  installOutside,
  postTo,
  recordMeasurement,
  startBackends,
  tearDown,
  type Backends,
  type Outside,
} from './support/world';

let backends: Backends;
let outside: Outside;

/** Cold start once, outside every test: the composition root and its libraries are loaded here. */
beforeAll(async () => {
  backends = await startBackends();
});

beforeEach(() => {
  outside = installOutside();
});

afterEach(tearDown);

const submit = (brief: unknown = BRIEF) => backends.lead.fetch(postTo('/api/lead', brief));

describe('lead-submitter — lead-request and validated-delivery', () => {
  it('delivers a valid brief once to the configured webhook and answers 202 after its receipt', async () => {
    const response = await submit();
    const delivered = JSON.parse(outside.webhook.calls[0]?.body ?? '{}') as Record<string, string>;
    expect([response.status, await response.json()]).toEqual([202, { status: 'accepted' }]);
    expect(outside.webhook.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `POST ${WEBHOOK_URL}`,
      `GET ${WEBHOOK_ECHO_URL}`,
    ]);
    expect(delivered).toEqual({ ...BRIEF, phone: `'${BRIEF.phone}`, secret: WEBHOOK_SECRET });
  });

  it('refuses an invalid brief with 400 naming the field, and never calls the webhook (envio branch A)', async () => {
    const response = await submit({ ...BRIEF, email: 'ana@example' });
    expect([response.status, await response.json(), outside.webhook.calls.length]).toEqual([
      400,
      { error: 'invalid_brief', fields: ['email'] },
      0,
    ]);
  });

  it('answers 502 delivery_failed when the webhook answers 5xx, without retrying it', async () => {
    outside.webhook.script = 'server-error';
    const response = await submit();
    expect([response.status, await response.json(), outside.webhook.calls.length]).toEqual([
      502,
      { error: 'delivery_failed' },
      1,
    ]);
  });

  /** @sdoc[REQ-0079] */
  it(
    'ends its wait for a silent webhook within 10 s, answering 504 delivery_timeout (REQ-0079)',
    { timeout: 20000 },
    async () => {
      outside.webhook.script = 'silent';
      const started = performance.now();
      const response = await submit();
      // Reported at the instrument's resolution, 0.01 s: a timer fires at or just after its delay.
      const waitedSeconds = Math.round((performance.now() - started) / 10) / 100;
      recordMeasurement('lead-submitter', 'REQ-0079', waitedSeconds, 's');
      expect([response.status, await response.json()]).toEqual([504, { error: 'delivery_timeout' }]);
      expect(waitedSeconds).toBeLessThanOrEqual(10);
    },
  );
});

describe('lead-submitter — lead-logs', () => {
  it('pushes start and end to Loki after the answer, with the answer correlation id and requirement', async () => {
    const response = await submit();
    await outside.flushBackground();
    const id = response.headers.get('x-correlation-id');
    const lines = outside.lokiLines().map(({ event, requirement, correlation_id, component }) => ({
      event,
      requirement,
      correlation_id,
      component,
    }));
    expect(lines).toEqual([
      { event: 'tbo.envio.start', requirement: 'REQ-0180', correlation_id: id, component: 'lead-submitter' },
      { event: 'tbo.envio.end', requirement: 'REQ-0180', correlation_id: id, component: 'lead-submitter' },
    ]);
  });

  it('logs the observed webhook status on a failed delivery, in place of end', async () => {
    outside.webhook.script = 'server-error';
    await submit();
    await outside.flushBackground();
    const error = outside.lokiLines().at(-1);
    expect([error?.event, error?.outcome, error?.status, error?.upstream_status]).toEqual([
      'tbo.envio.error',
      'delivery_failed',
      502,
      500,
    ]);
  });

  it('logs the refusal of an invalid brief without any value of it', async () => {
    await submit({ ...BRIEF, email: 'ana@example' });
    await outside.flushBackground();
    const logged = JSON.stringify([outside.lokiLines(), outside.stdout]);
    const values = [...Object.values(BRIEF), 'ana@example', WEBHOOK_URL, WEBHOOK_SECRET];
    expect(outside.lokiLines().at(-1)?.outcome).toBe('invalid_brief');
    expect(values.filter((value) => logged.includes(value))).toEqual([]);
  });

  /** @sdoc[REQ-0078] */
  it('answers 202 the same, without waiting, when Loki fails or never answers (REQ-0078)', async () => {
    const answers = async (mode: Outside['loki']['mode']) => {
      outside.loki.mode = mode;
      const accepted = await submit();
      return [accepted.status, await accepted.json()];
    };
    const altered = await countAlterations(answers);
    recordMeasurement('lead-submitter', 'REQ-0078', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
