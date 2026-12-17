// @unit[lead-response] @sdoc[REQ-0074] @sdoc[REQ-0146] @sdoc[REQ-0164] @sdoc[REQ-0196]
// Turns an outcome into the HTTP response, carrying only an acceptance or an
// error code, never the input or a setting (docs/design/lead-submitter.md,
// ADR-0004). No CORS header is ever sent; the upstream status is logged, never answered.
import type { SchemaResult } from './lead-brief-schema.js';
import type { GuardVerdict } from './lead-request-guard.js';
import type { DeliveryOutcome } from './lead-webhook-client.js';

export type ResponseOutcome = DeliveryOutcome | GuardVerdict | SchemaResult | 'unconfigured' | 'internal_error';

export type LeadResponseStatus = 202 | 400 | 405 | 413 | 415 | 500 | 502 | 503 | 504;

export interface LeadResponseResult {
  response: Response;
  status: LeadResponseStatus;
}

type OutcomeKey = Exclude<ResponseOutcome, object> | Extract<ResponseOutcome, object>['kind'];

const ANSWERS: Record<OutcomeKey, { status: LeadResponseStatus; code: string }> = {
  received: { status: 202, code: 'accepted' },
  method_not_allowed: { status: 405, code: 'method_not_allowed' },
  unsupported_media_type: { status: 415, code: 'unsupported_media_type' },
  body_too_large: { status: 413, code: 'body_too_large' },
  malformed_body: { status: 400, code: 'invalid_request' },
  invalid: { status: 400, code: 'invalid_brief' },
  unconfigured: { status: 503, code: 'delivery_unavailable' },
  failed: { status: 502, code: 'delivery_failed' },
  timeout: { status: 504, code: 'delivery_timeout' },
  internal_error: { status: 500, code: 'internal_error' },
  // Assumption: an accepted request or a valid brief is a step, never a final outcome; reaching
  // the response with one is a fault of the caller, answered as an internal error, never as 202.
  accepted: { status: 500, code: 'internal_error' },
  valid: { status: 500, code: 'internal_error' },
};

/** The code an outcome is logged with: 'accepted' for a receipt, else the response's error code. */
export function responseCode(outcome: ResponseOutcome): string {
  return ANSWERS[outcomeKey(outcome)].code;
}

export function buildLeadResponse(outcome: ResponseOutcome, correlationId: string): LeadResponseResult {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Correlation-Id': correlationId,
  });
  const { status, code } = ANSWERS[outcomeKey(outcome)];
  if (status === 405) headers.set('Allow', 'POST');
  const body =
    status === 202
      ? { status: code }
      : typeof outcome === 'object' && outcome.kind === 'invalid'
        ? { error: code, fields: outcome.fields }
        : { error: code };
  return { response: new Response(JSON.stringify(body), { status, headers }), status };
}

function outcomeKey(outcome: ResponseOutcome): OutcomeKey {
  return typeof outcome === 'object' ? outcome.kind : outcome;
}
