// @unit[lead-webhook-client] @sdoc[REQ-0079] @sdoc[REQ-0080] @sdoc[REQ-0071] @sdoc[REQ-0147] @sdoc[REQ-0196]
// Delivers one neutralized brief to the webhook with one call bounded at
// 8000 ms including redirects, and reports what it observed
// (docs/design/lead-submitter.md, ADR-0006, ADR-0007, ADR-0013, D4).
// Nothing of the upstream answer — body, headers, messages — is copied into the result.
import { neutralizeCellText } from './cell-text-neutralizer.js';
import { BRIEF_FIELDS, type LeadBrief } from './lead-brief-schema.js';
import { classifyReceipt } from './receipt-classifier.js';

export type DeliveryOutcome =
  { kind: 'received' } | { kind: 'failed'; upstream_status: number | null } | { kind: 'timeout' };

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

/** ADR-0006: one bound over the POST, every redirect and the reading of the answer. */
const UPSTREAM_BOUND_MS = 8000;
/** D4: Apps Script answers with one 302; 3 leaves room without allowing a loop. */
const MAX_REDIRECTS = 3;
const GET_REDIRECTS = new Set([301, 302, 303]);
const REPEAT_REDIRECTS = new Set([307, 308]);

export function createLeadWebhookClient(deps: LeadWebhookClientDeps): LeadWebhookClient {
  return {
    async deliver(brief, webhookUrl, webhookSecret) {
      const signal = deps.abortAfter(UPSTREAM_BOUND_MS);
      const startedAt = deps.now();
      const chain = { redirectsFollowed: 0 };
      let outcome: DeliveryOutcome;
      try {
        outcome = await deliverOnce(deps, signal, chain, webhookUrl, deliveryBody(brief, webhookSecret));
      } catch {
        // No HTTP answer was observed: none is invented, and the error message is never kept.
        outcome = { kind: 'failed', upstream_status: null };
      }
      // Once the signal has fired, whatever arrived after it is a local timeout, never a receipt.
      if (signal.aborted) outcome = { kind: 'timeout' };
      const upstreamWaitMs = Math.min(UPSTREAM_BOUND_MS, Math.max(0, deps.now() - startedAt));
      return { outcome, upstreamWaitMs, redirectsFollowed: chain.redirectsFollowed };
    },
  };
}

/** One delivery, redirects followed by hand so none is ever followed to anything but https:. */
async function deliverOnce(
  deps: LeadWebhookClientDeps,
  signal: AbortSignal,
  chain: { redirectsFollowed: number },
  webhookUrl: URL,
  body: string,
): Promise<DeliveryOutcome> {
  let url = webhookUrl;
  let init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    redirect: 'manual',
    signal,
  };
  for (;;) {
    const response = await deps.fetch(url.href, init);
    if (!GET_REDIRECTS.has(response.status) && !REPEAT_REDIRECTS.has(response.status)) {
      const { verdict } = await classifyReceipt({
        status: response.status,
        contentType: response.headers.get('Content-Type'),
        body: response.body,
      });
      return verdict === 'received' ? { kind: 'received' } : { kind: 'failed', upstream_status: response.status };
    }
    await response.body?.cancel();
    const next = redirectTarget(url, response.headers.get('Location'));
    if (next === null || chain.redirectsFollowed >= MAX_REDIRECTS) {
      return { kind: 'failed', upstream_status: response.status };
    }
    chain.redirectsFollowed += 1;
    url = next;
    // A 301, 302 or 303 is followed with a GET without body, as Apps Script expects; 307 and 308 repeat the POST.
    if (GET_REDIRECTS.has(response.status)) init = { method: 'GET', redirect: 'manual', signal };
  }
}

/** The Location resolved against the current URL; null when missing, unparsable or not https:. */
function redirectTarget(current: URL, location: string | null): URL | null {
  if (location === null) return null;
  try {
    const target = new URL(location, current);
    return target.protocol === 'https:' ? target : null;
  } catch {
    return null;
  }
}

/** The nine values, each neutralized (ADR-0007), plus the shared secret in the body only (ADR-0013). */
function deliveryBody(brief: LeadBrief, webhookSecret: string): string {
  const fields = Object.fromEntries(BRIEF_FIELDS.map((field) => [field, neutralizeCellText(brief[field])]));
  return JSON.stringify({ ...fields, secret: webhookSecret });
}
