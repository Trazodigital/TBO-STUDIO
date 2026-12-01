// @unit[lead-client] @sdoc[REQ-0068] @sdoc[REQ-0144] @sdoc[REQ-0073] @sdoc[REQ-0082]
// Sends one reviewed brief to /api/lead, waits at most 10 s, and classifies the answer of that
// attempt (docs/design/frontend.md, lead-client). REQ-0144's 10 s is an end-to-end ceiling, so the
// attempt itself is bounded at 9500 ms, a 500 ms margin for timer and event-loop lateness. No retry
// inside: a retry is a new attempt the visitor confirms (REQ-0082, REQ-0143).
import { fields, type FieldKey } from './field-catalog';

export type LeadOutcome =
  | { readonly kind: 'accepted' }
  | { readonly kind: 'rejected'; readonly fields: readonly FieldKey[] }
  | { readonly kind: 'failed'; readonly status: number }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'network' };

export interface LeadClientDeps {
  readonly fetch: typeof fetch;
  /** The 9500 ms bound of the attempt, AbortSignal.timeout in production. */
  readonly timeoutSignal: (milliseconds: number) => AbortSignal;
  readonly now: () => number;
}

export interface LeadSendResult {
  readonly outcome: LeadOutcome;
  /** Client wait of the attempt, 0..9500 ms. */
  readonly clientWaitMs: number;
}

export interface LeadClient {
  send(brief: Readonly<Record<FieldKey, string>>): Promise<LeadSendResult>;
}

const LEAD_URL = '/api/lead';
const CLIENT_WAIT_MS = 9500;
const FIELD_KEYS: readonly FieldKey[] = fields.map((definition) => definition.key);

/** The body is exactly the nine keys and nothing else (lead-submitter lead-brief-schema). */
function bodyOf(brief: Readonly<Record<FieldKey, string>>): string {
  return JSON.stringify(Object.fromEntries(FIELD_KEYS.map((key) => [key, brief[key]])));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Only the named fields of a 400 invalid_brief that are keys of the catalog are kept. */
function namedFields(body: unknown): FieldKey[] {
  if (typeof body !== 'object' || body === null) return [];
  const { error, fields: named } = body as { error?: unknown; fields?: unknown };
  if (error !== 'invalid_brief' || !Array.isArray(named)) return [];
  return FIELD_KEYS.filter((key) => named.includes(key));
}

async function classify(response: Response): Promise<LeadOutcome> {
  const { status } = response;
  if (status === 202) return { kind: 'accepted' }; // REQ-0068: the only acceptance.
  if (status >= 400 && status <= 499 && status !== 429) {
    if (status !== 400) return { kind: 'rejected', fields: [] };
    // Read inside the 9500 ms signal: a body that never ends is still bounded (REQ-0144).
    return { kind: 'rejected', fields: namedFields(parseJson(await response.text())) };
  }
  // 429 of the WAF, 5xx (504 delivery_timeout included, REQ-0073), any other status; D12: a 2xx other than 202.
  return { kind: 'failed', status };
}

export function createLeadClient(deps: LeadClientDeps): LeadClient {
  return {
    async send(brief) {
      const startedAt = deps.now();
      const signal = deps.timeoutSignal(CLIENT_WAIT_MS);
      let outcome: LeadOutcome;
      try {
        const response = await deps.fetch(LEAD_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyOf(brief),
          signal,
        });
        outcome = await classify(response);
      } catch {
        outcome = { kind: 'network' };
      }
      // Once the bound fired, whatever arrived or failed is a timeout (REQ-0144).
      if (signal.aborted) outcome = { kind: 'timeout' };
      const clientWaitMs = Math.min(CLIENT_WAIT_MS, Math.max(0, deps.now() - startedAt));
      return { outcome, clientWaitMs };
    },
  };
}
