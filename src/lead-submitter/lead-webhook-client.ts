// @unit[lead-webhook-client]
// Stub generated from docs/design/lead-submitter.md (unit lead-webhook-client):
// the signature from its inputs and outputs and a default return, nothing else.
import type { LeadBrief } from './lead-brief-schema';

export type DeliveryOutcome =
  | { kind: 'received' }
  | { kind: 'failed'; upstream_status: number | null }
  | { kind: 'timeout' };

export interface DeliveryResult {
  outcome: DeliveryOutcome;
  /** ms, range 0..8000 */
  upstreamWaitMs: number;
  /** count, range 0..3 */
  redirectsFollowed: number;
}

export interface LeadWebhookClientDeps {
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  /** AbortSignal.timeout in production. */
  abortAfter: (ms: number) => AbortSignal;
  now: () => number;
}

export interface LeadWebhookClient {
  deliver(brief: LeadBrief, webhookUrl: URL, webhookSecret: string): Promise<DeliveryResult>;
}

export function createLeadWebhookClient(deps: LeadWebhookClientDeps): LeadWebhookClient {
  void deps;
  return null as unknown as LeadWebhookClient;
}
