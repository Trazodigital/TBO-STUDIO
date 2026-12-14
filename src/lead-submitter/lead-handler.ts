// @unit[lead-handler] @sdoc[REQ-0127] @sdoc[REQ-0163] @sdoc[REQ-0204] @sdoc[REQ-0078] @sdoc[REQ-0069] @sdoc[REQ-0195] @sdoc[REQ-0200]
// Runs one submission in order — guard, validation, configuration, delivery,
// response — and hands its log events to the sink after the response
// (docs/design/lead-submitter.md, D8, D9). Nothing of the brief is kept after
// the response: no store, no cache, no module-scope state. The composition root
// src/api/lead.ts wires the real adapters.
import { checkLeadBrief } from './lead-brief-schema.js';
import type { LeadLogRecord, LeadLogSink } from './lead-log-sink.js';
import { guardLeadRequest } from './lead-request-guard.js';
import { buildLeadResponse, responseCode, type ResponseOutcome } from './lead-response.js';
import type { LeadWebhookClient } from './lead-webhook-client.js';
import type { SubmitterConfig } from './submitter-config.js';

export interface LeadHandlerDeps {
  config: SubmitterConfig;
  webhookClient: LeadWebhookClient;
  logSink: LeadLogSink;
  waitUntil: (promise: Promise<unknown>) => void;
  newCorrelationId: () => string;
  now: () => number;
}

export interface LeadHandlerResult {
  response: Response;
  correlationId: string;
}

export async function handleLeadRequest(request: Request, deps: LeadHandlerDeps): Promise<LeadHandlerResult> {
  // D8: the id is always the server's; a client-sent X-Correlation-Id is never read.
  const correlationId = deps.newCorrelationId();
  const startedAt = deps.now();
  record(deps, { event: 'tbo.envio.start', correlationId });

  let outcome: ResponseOutcome;
  try {
    outcome = await decide(request, deps);
  } catch {
    // Any unexpected exception is answered with no detail: its message may hold the URL or the secret.
    outcome = 'internal_error';
  }
  const { response, status } = buildLeadResponse(outcome, correlationId);

  record(deps, {
    event: status === 202 ? 'tbo.envio.end' : 'tbo.envio.error',
    correlationId,
    outcome: responseCode(outcome),
    status,
    upstreamStatus: typeof outcome === 'object' && outcome.kind === 'failed' ? outcome.upstream_status : null,
    elapsedMs: deps.now() - startedAt,
  });
  handOverPush(deps);
  return { response, correlationId };
}

async function decide(request: Request, deps: LeadHandlerDeps): Promise<ResponseOutcome> {
  const { verdict } = await guardLeadRequest({
    method: request.method,
    contentType: request.headers.get('Content-Type'),
    declaredBodyLength: declaredBodyLength(request.headers.get('Content-Length')),
    body: request.body,
  });
  if (verdict.kind !== 'accepted') return verdict;
  // D9: validation runs before the configuration is read, so an invalid brief is always a 4xx.
  const { result } = checkLeadBrief(verdict.json);
  if (result.kind !== 'valid') return result;
  if (deps.config.mode !== 'ready') return 'unconfigured';
  const { webhookUrl, webhookSecret } = deps.config;
  return (await deps.webhookClient.deliver(result.brief, webhookUrl, webhookSecret)).outcome;
}

/** null when the header is absent, NaN when it is not a decimal number. */
function declaredBodyLength(header: string | null): number | null {
  if (header === null) return null;
  const value = header.trim();
  return /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
}

/** Logging never blocks or changes the answer (REQ-0078): a failing sink is ignored. */
function record(deps: LeadHandlerDeps, event: LeadLogRecord): void {
  try {
    deps.logSink.record(event);
  } catch {
    // Fail-open by design.
  }
}

/** The push runs after the response, inside waitUntil; its failure never reaches the answer. */
function handOverPush(deps: LeadHandlerDeps): void {
  try {
    deps.waitUntil(deps.logSink.push().catch(() => undefined));
  } catch {
    // Fail-open by design.
  }
}
