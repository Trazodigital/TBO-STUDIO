// @unit[token-response]
// Unit tests of token-response (docs/design/token-issuer.md), written before the code.
// Requirements: REQ-0086 (a 429 is not blamed on a session count), REQ-0150 (a
// rejection answers an error without the key), REQ-0161, REQ-0199 (only the
// ephemeral credential or an error reaches the browser). ADR-0004, ADR-0010.
import { describe, expect, it } from 'vitest';
import { buildTokenResponse, type ResponseOutcome } from './token-response';

const CORRELATION_ID = '9b2f4c1e-0d6a-4f7e-9a51-3c2d8e7f6a10';

const ROWS: Array<[string, ResponseOutcome, number, Record<string, string>]> = [
  ['issued', { kind: 'issued', token: 'auth_tokens/ephemeral-1' }, 200, { token: 'auth_tokens/ephemeral-1' }],
  ['method_not_allowed', 'method_not_allowed', 405, { error: 'method_not_allowed' }],
  ['body_not_allowed', 'body_not_allowed', 413, { error: 'body_not_allowed' }],
  ['unconfigured', 'unconfigured', 503, { error: 'voice_unavailable' }],
  ['busy (Gemini 429)', { kind: 'busy' }, 503, { error: 'provider_busy' }],
  ['timeout', { kind: 'timeout' }, 504, { error: 'provider_timeout' }],
  ['failed', { kind: 'failed' }, 502, { error: 'provider_error' }],
  ['internal_error', 'internal_error', 500, { error: 'internal_error' }],
];

describe('token-response — status and body per outcome', () => {
  // @unit[token-response]
  it.each(ROWS)('answers %s with the status of the table', (_label, outcome, status) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).response.status).toBe(status);
  });

  // @unit[token-response]
  it.each(ROWS)('reports %s with the same status as its response', (_label, outcome, status) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).status).toBe(status);
  });

  // @unit[token-response] @security[stored-data]
  it.each(ROWS)(
    'answers %s with exactly the body of the table, nothing more',
    async (_label, outcome, _status, body) => {
      expect(await buildTokenResponse(outcome, CORRELATION_ID).response.json()).toEqual(body);
    },
  );
});

describe('token-response — headers', () => {
  // @unit[token-response]
  it('adds Allow: POST to the 405 answer', () => {
    expect(buildTokenResponse('method_not_allowed', CORRELATION_ID).response.headers.get('Allow')).toBe('POST');
  });

  // @unit[token-response]
  it.each(ROWS.filter(([label]) => label !== 'method_not_allowed'))('adds no Allow header to %s', (_label, outcome) => {
    const { response } = buildTokenResponse(outcome, CORRELATION_ID);
    expect([response.status > 0, response.headers.has('Allow')]).toEqual([true, false]);
  });

  // @unit[token-response]
  it.each(ROWS)('marks %s as JSON in UTF-8', (_label, outcome) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).response.headers.get('Content-Type')).toBe(
      'application/json; charset=utf-8',
    );
  });

  // @unit[token-response] @security[stored-data]
  it.each(ROWS)('forbids caching of %s (Cache-Control: no-store)', (_label, outcome) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).response.headers.get('Cache-Control')).toBe('no-store');
  });

  // @unit[token-response]
  it.each(ROWS)('forbids content sniffing of %s', (_label, outcome) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  // @unit[token-response]
  it.each(ROWS)('carries the correlation id on %s', (_label, outcome) => {
    expect(buildTokenResponse(outcome, CORRELATION_ID).response.headers.get('X-Correlation-Id')).toBe(CORRELATION_ID);
  });

  /** ADR-0004: no CORS header at all, so other sites cannot call the function from a browser. */
  // @unit[token-response] @security[input-validation]
  it.each(ROWS)('sends no Access-Control-Allow-Origin header, with * or any value, on %s', (_label, outcome) => {
    const { response } = buildTokenResponse(outcome, CORRELATION_ID);
    expect([response.status > 0, response.headers.has('Access-Control-Allow-Origin')]).toEqual([true, false]);
  });
});
