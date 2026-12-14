// @unit[token-response] @sdoc[REQ-0161] @sdoc[REQ-0199]
// Turns an outcome into the HTTP response, carrying only the ephemeral
// credential or an error code, never the key (docs/design/token-issuer.md,
// ADR-0004, ADR-0010). No CORS header is ever sent.

import type { IssuanceOutcome } from './gemini-token-source.js';
import type { GuardVerdict } from './token-request-guard.js';

export type ResponseOutcome = IssuanceOutcome | Exclude<GuardVerdict, 'accepted'> | 'unconfigured' | 'internal_error';

export type TokenResponseStatus = 200 | 405 | 413 | 500 | 502 | 503 | 504;

export interface TokenResponse {
  response: Response;
  status: TokenResponseStatus;
}

type ErrorOutcome = Exclude<ResponseOutcome, { kind: 'issued' }>;
type ErrorKey = Exclude<ErrorOutcome, object> | Extract<ErrorOutcome, object>['kind'];

const ERRORS: Record<ErrorKey, { status: Exclude<TokenResponseStatus, 200>; code: string }> = {
  method_not_allowed: { status: 405, code: 'method_not_allowed' },
  body_not_allowed: { status: 413, code: 'body_not_allowed' },
  unconfigured: { status: 503, code: 'voice_unavailable' },
  busy: { status: 503, code: 'provider_busy' },
  timeout: { status: 504, code: 'provider_timeout' },
  failed: { status: 502, code: 'provider_error' },
  internal_error: { status: 500, code: 'internal_error' },
};

/** The code an outcome is logged with: 'issued' for a credential, else the response's error code. */
export function responseCode(outcome: ResponseOutcome): string {
  return isIssued(outcome) ? 'issued' : ERRORS[errorKey(outcome)].code;
}

export function buildTokenResponse(outcome: ResponseOutcome, correlationId: string): TokenResponse {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Correlation-Id': correlationId,
  });
  if (isIssued(outcome)) return answer(200, { token: outcome.token }, headers);
  const { status, code } = ERRORS[errorKey(outcome)];
  if (status === 405) headers.set('Allow', 'POST');
  return answer(status, { error: code }, headers);
}

function isIssued(outcome: ResponseOutcome): outcome is { kind: 'issued'; token: string } {
  return typeof outcome === 'object' && outcome.kind === 'issued';
}

function errorKey(outcome: ErrorOutcome): ErrorKey {
  return typeof outcome === 'object' ? outcome.kind : outcome;
}

function answer(
  status: TokenResponseStatus,
  body: { token: string } | { error: string },
  headers: Headers,
): TokenResponse {
  return { response: new Response(JSON.stringify(body), { status, headers }), status };
}
