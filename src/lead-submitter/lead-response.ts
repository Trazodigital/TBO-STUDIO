// @unit[lead-response]
// Stub generated from docs/design/lead-submitter.md (unit lead-response):
// the signature from its inputs and outputs and a default return, nothing else.
import type { SchemaResult } from './lead-brief-schema';
import type { GuardVerdict } from './lead-request-guard';
import type { DeliveryOutcome } from './lead-webhook-client';

export type ResponseOutcome = DeliveryOutcome | GuardVerdict | SchemaResult | 'unconfigured' | 'internal_error';

export type LeadResponseStatus = 202 | 400 | 405 | 413 | 415 | 500 | 502 | 503 | 504;

export interface LeadResponseResult {
  response: Response;
  status: LeadResponseStatus;
}

export function buildLeadResponse(outcome: ResponseOutcome, correlationId: string): LeadResponseResult {
  void outcome;
  void correlationId;
  return null as unknown as LeadResponseResult;
}
