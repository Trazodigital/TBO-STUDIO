/**
 * Component test of token-issuer.
 *
 * @component[token-issuer]
 *
 * Through its own interfaces only: `token-request` in (a POST to the default export of the
 * composition root src/api/voice-token.ts, as the browser sends it), `token-source` out (the fake
 * Gemini token source: an in-memory Gemini `auth_tokens` endpoint behind the global fetch the real
 * @google/genai 3.2.0 client calls), `token-logs` out (the in-memory log sink: an in-memory Loki
 * push endpoint, and the lines written to standard output). See it/support/world.ts.
 *
 * Each test covers an interaction once; the rules the unit tests already show (the guard's limits,
 * the response table, each configuration error) are not repeated.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - The credential windows are 60 s and 1800 s (test data, any valid pair).
 * - D4 of docs/design/token-issuer.md is verified here as far as a fake allows: the real SDK sends
 *   `POST /v1beta/auth_tokens` with `uses: 1`, and reports its own 5000 ms timeout so the outcome is
 *   `provider_timeout`. Whether the real Google server accepts v1beta stays open (no network here).
 * - REQ-0087 is measured here, on the component that logs: "functional alterations or blocks" counts
 *   each failing or indefinitely pending Loki run whose answer (status and body shape) differs from
 *   the run with Loki available, or that does not answer within 5 s.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  GEMINI_API_KEY,
  GEMINI_AUTH_TOKENS_URL,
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

/** Cold start once, outside every test: the composition root and the SDK are loaded here. */
beforeAll(async () => {
  backends = await startBackends();
});

beforeEach(() => {
  outside = installOutside();
});

afterEach(tearDown);

const requestCredential = () => backends.voiceToken.fetch(postTo('/api/voice-token'));

describe('token-issuer — token-request and token-source', () => {
  it('answers a POST with the single-use credential the token source issued, the key kept server-side', async () => {
    const response = await requestCredential();
    const body = await response.text();
    const call = outside.gemini.calls[0];
    expect([response.status, JSON.parse(body)]).toEqual([200, { token: outside.gemini.issued[0] }]);
    expect([outside.gemini.calls.length, call?.url, call?.apiKey]).toEqual([1, GEMINI_AUTH_TOKENS_URL, GEMINI_API_KEY]);
    expect(call?.body.uses).toBe(1);
    expect(body).not.toContain(GEMINI_API_KEY);
  });

  it('asks Gemini for a fresh credential on every request, one call each (no reuse, no retry)', async () => {
    const first = (await (await requestCredential()).json()) as { token: string };
    const second = (await (await requestCredential()).json()) as { token: string };
    expect([outside.gemini.calls.length, first.token !== second.token]).toEqual([2, true]);
  });

  it('answers 503 provider_busy, once, when Gemini answers 429', async () => {
    outside.gemini.script = 'busy';
    const response = await requestCredential();
    expect([response.status, await response.json(), outside.gemini.calls.length]).toEqual([
      503,
      { error: 'provider_busy' },
      1,
    ]);
  });

  it(
    'answers 504 provider_timeout when Gemini does not answer within the SDK timeout (D4)',
    { timeout: 15000 },
    async () => {
      outside.gemini.script = 'silent';
      const started = performance.now();
      const response = await requestCredential();
      const waitedMs = performance.now() - started;
      expect([response.status, await response.json()]).toEqual([504, { error: 'provider_timeout' }]);
      expect(waitedMs).toBeLessThan(10000);
    },
  );
});

describe('token-issuer — token-logs', () => {
  it('pushes start and end to Loki after the answer, with the answer correlation id and requirement', async () => {
    const response = await requestCredential();
    await outside.flushBackground();
    const id = response.headers.get('x-correlation-id');
    const lines = outside.lokiLines().map(({ event, requirement, correlation_id, component }) => ({
      event,
      requirement,
      correlation_id,
      component,
    }));
    expect(lines).toEqual([
      { event: 'tbo.voz_inicio.start', requirement: 'REQ-0183', correlation_id: id, component: 'token-issuer' },
      { event: 'tbo.voz_inicio.end', requirement: 'REQ-0183', correlation_id: id, component: 'token-issuer' },
    ]);
  });

  it('pushes with the configured Basic Auth credential and writes the same lines to standard output', async () => {
    await requestCredential();
    await outside.flushBackground();
    const expected = `Basic ${Buffer.from('it-loki-user:it-loki-token-not-real').toString('base64')}`;
    expect(outside.loki.pushes.map((push) => push.authorization)).toEqual([expected]);
    expect(outside.stdout.map((line) => line.event)).toEqual(['tbo.voz_inicio.start', 'tbo.voz_inicio.end']);
  });

  it('logs the error event in place of end when the issuance fails', async () => {
    outside.gemini.script = 'busy';
    const response = await requestCredential();
    await outside.flushBackground();
    const error = outside.lokiLines().at(-1);
    expect([outside.lokiLines().length, error?.event, error?.outcome, error?.status]).toEqual([
      2,
      'tbo.voz_inicio.error',
      'provider_busy',
      response.status,
    ]);
  });

  it('never logs the key, the credential or the Loki token', async () => {
    await requestCredential();
    await outside.flushBackground();
    const logged = JSON.stringify([outside.lokiLines(), outside.stdout]);
    const secrets = [GEMINI_API_KEY, outside.gemini.issued[0], 'it-loki-token-not-real'];
    expect(secrets.filter((secret) => secret !== undefined && logged.includes(secret))).toEqual([]);
  });

  /** @sdoc[REQ-0087] */
  it('answers the same, without waiting, when Loki fails or never answers (REQ-0087)', async () => {
    const answers = async (mode: Outside['loki']['mode']) => {
      outside.loki.mode = mode;
      const issued = await requestCredential();
      outside.gemini.script = 'busy';
      const refused = await requestCredential();
      outside.gemini.script = 'issue';
      return [issued.status, Object.keys(await issued.json()), refused.status, await refused.json()];
    };
    const altered = await countAlterations(answers);
    recordMeasurement('token-issuer', 'REQ-0087', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
