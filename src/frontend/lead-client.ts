// @unit[lead-client]
// Stub of lead-client (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { FieldKey } from './field-catalog';

export type LeadOutcome =
  | { readonly kind: 'accepted' }
  | { readonly kind: 'rejected'; readonly fields: readonly FieldKey[] }
  | { readonly kind: 'failed'; readonly status: number }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'network' };

export interface LeadClientDeps {
  readonly fetch: typeof fetch;
  /** The 10 s bound, AbortSignal.timeout in production. */
  readonly timeoutSignal: (milliseconds: number) => AbortSignal;
  readonly now: () => number;
}

export interface LeadSendResult {
  readonly outcome: LeadOutcome;
  /** Client wait of the attempt, 0..10000 ms. */
  readonly clientWaitMs: number;
}

export interface LeadClient {
  send(brief: Readonly<Record<FieldKey, string>>): Promise<LeadSendResult>;
}

export function createLeadClient(_deps: LeadClientDeps): LeadClient {
  return null as unknown as LeadClient;
}
