// @unit[lead-response]
// Unit tests of lead-response (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0074, REQ-0146, REQ-0164 (202 only on receipt; a failure never 202),
// REQ-0069, REQ-0195 (4xx for an invalid payload), REQ-0196 (202 claims receipt, not final
// storage). ADR-0004 (no CORS header), D8.
// Interface lead-request (frontend -> lead-submitter) crosses the trust boundary:
// template input-validation (an answer never echoes the input).
import { describe, expect, it } from 'vitest';
import { buildLeadResponse, type ResponseOutcome } from './lead-response';

const ID = '5d1e7a2c-3b4f-4e6a-9c8d-1f2e3a4b5c6d';

const ROWS: [string, ResponseOutcome, number, Record<string, unknown>][] = [
  ['received', { kind: 'received' }, 202, { status: 'accepted' }],
  ['method_not_allowed', { kind: 'method_not_allowed' }, 405, { error: 'method_not_allowed' }],
  ['unsupported_media_type', { kind: 'unsupported_media_type' }, 415, { error: 'unsupported_media_type' }],
  ['body_too_large', { kind: 'body_too_large' }, 413, { error: 'body_too_large' }],
  ['malformed_body', { kind: 'malformed_body' }, 400, { error: 'invalid_request' }],
  ['an invalid brief', { kind: 'invalid', fields: ['email'] }, 400, { error: 'invalid_brief', fields: ['email'] }],
  ['unconfigured', 'unconfigured', 503, { error: 'delivery_unavailable' }],
  ['failed', { kind: 'failed', upstream_status: 500 }, 502, { error: 'delivery_failed' }],
  ['timeout', { kind: 'timeout' }, 504, { error: 'delivery_timeout' }],
  ['internal_error', 'internal_error', 500, { error: 'internal_error' }],
];

describe('lead-response — status and body of every outcome', () => {
  // @unit[lead-response]
  it.each(ROWS)('maps %s to its status and body', async (_label, outcome, status, body) => {
    const result = buildLeadResponse(outcome, ID);
    expect([result.status, result.response.status, await result.response.json()]).toEqual([status, status, body]);
  });

  // @unit[lead-response]
  it('answers 202 only for received: every other outcome is a 4xx or a 5xx (REQ-0074, REQ-0164 error)', () => {
    const statuses = ROWS.filter(([label]) => label !== 'received').map(
      ([, outcome]) => buildLeadResponse(outcome, ID).status,
    );
    expect([statuses.length, statuses.includes(202), statuses.every((s) => s >= 400 && s <= 599)]).toEqual([
      9,
      false,
      true,
    ]);
  });

  // @unit[lead-response]
  it('lists every invalid field name of an invalid brief', async () => {
    const { response } = buildLeadResponse({ kind: 'invalid', fields: ['name', 'email', 'budget'] }, ID);
    const body = (await response.json()) as { error: string; fields: string[] };
    expect([body.error, [...body.fields].sort()]).toEqual(['invalid_brief', ['budget', 'email', 'name']]);
  });

  // @unit[lead-response]
  it('answers a 405 with Allow: POST', () => {
    const { response } = buildLeadResponse({ kind: 'method_not_allowed' }, ID);
    expect(response.headers.get('allow')).toBe('POST');
  });

  // @unit[lead-response]
  it.each(ROWS.filter(([label]) => label !== 'method_not_allowed'))(
    'sends no Allow header with %s',
    (_label, outcome) => {
      const { response } = buildLeadResponse(outcome, ID);
      expect([response.status > 0, response.headers.has('allow')]).toEqual([true, false]);
    },
  );
});

describe('lead-response — headers on every response', () => {
  // @unit[lead-response]
  it.each(ROWS)('carries the JSON type, no-store, nosniff and the correlation id with %s', (_label, outcome) => {
    const { response } = buildLeadResponse(outcome, ID);
    const h = response.headers;
    expect([
      h.get('content-type'),
      h.get('cache-control'),
      h.get('x-content-type-options'),
      h.get('x-correlation-id'),
    ]).toEqual(['application/json; charset=utf-8', 'no-store', 'nosniff', ID]);
  });

  /** ADR-0004: the same-origin policy is kept by never sending a CORS header. */
  // @unit[lead-response] @security[input-validation]
  it.each(ROWS)('never sends Access-Control-Allow-Origin with %s', (_label, outcome) => {
    const { response } = buildLeadResponse(outcome, ID);
    expect([response.status > 0, response.headers.has('access-control-allow-origin')]).toEqual([true, false]);
  });
});

describe('lead-response — nothing but the code leaves (threat lead-request I)', () => {
  /** The upstream status is logged (REQ-0071), never answered. */
  // @unit[lead-response] @security[input-validation]
  it('never carries the upstream status of a failed delivery', async () => {
    const { response } = buildLeadResponse({ kind: 'failed', upstream_status: 418 }, ID);
    const text = (await response.text()) + JSON.stringify([...response.headers.entries()]);
    expect([response.status, text.includes('418')]).toEqual([502, false]);
  });

  /** REQ-0196: the 202 claims receipt by the integration, never final storage. */
  // @unit[lead-response]
  it('answers a receipt with exactly {"status":"accepted"} and nothing more', async () => {
    const { response } = buildLeadResponse({ kind: 'received' }, ID);
    expect(await response.text()).toBe('{"status":"accepted"}');
  });

  // @unit[lead-response] @security[input-validation]
  it('answers an internal error with exactly {"error":"internal_error"}, no detail', async () => {
    const { response } = buildLeadResponse('internal_error', ID);
    expect(await response.text()).toBe('{"error":"internal_error"}');
  });
});
