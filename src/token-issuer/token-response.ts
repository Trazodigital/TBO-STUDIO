// @unit[token-response]
// Stub generated from docs/design/token-issuer.md, unit token-response.
// Turns an outcome into the HTTP response, carrying only the ephemeral
// credential or an error code, never the key.

import type { IssuanceOutcome } from './gemini-token-source';
import type { GuardVerdict } from './token-request-guard';

export type ResponseOutcome =
  | IssuanceOutcome
  | Exclude<GuardVerdict, 'accepted'>
  | 'unconfigured'
  | 'internal_error';

export type TokenResponseStatus = 200 | 405 | 413 | 500 | 502 | 503 | 504;

export interface TokenResponse {
  response: Response;
  status: TokenResponseStatus;
}

export function buildTokenResponse(outcome: ResponseOutcome, correlationId: string): TokenResponse {
  void outcome;
  void correlationId;
  return null as never;
}
