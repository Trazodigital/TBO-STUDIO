// @unit[lead-handler]
// Stub generated from docs/design/lead-submitter.md (unit lead-handler):
// the signature from its inputs and outputs and a default return, nothing else.
import type { LeadLogSink } from './lead-log-sink';
import type { SubmitterConfig } from './submitter-config';
import type { LeadWebhookClient } from './lead-webhook-client';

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
  void request;
  void deps;
  return null as unknown as LeadHandlerResult;
}
