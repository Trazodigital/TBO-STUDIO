// @unit[voice-token-handler] @sdoc[REQ-0124] @sdoc[REQ-0157] @sdoc[REQ-0087] @sdoc[REQ-0201]
// Runs one credential request in order (guard, configuration, issuance,
// response) and hands its log events to the sink after the response
// (docs/design/token-issuer.md). The composition root src/api/voice-token.ts
// wires the real adapters.

import type { GeminiTokenSource } from './gemini-token-source.js';
import type { IssuerConfig } from './issuer-config.js';
import type { TokenLogRecord, TokenLogSink } from './token-log-sink.js';
import { guardTokenRequest } from './token-request-guard.js';
import { buildTokenResponse, responseCode, type ResponseOutcome } from './token-response.js';

export interface VoiceTokenHandlerDeps {
  /** The cold-start result of issuer-config. */
  config: IssuerConfig;
  tokenSource: GeminiTokenSource;
  logSink: TokenLogSink;
  /** waitUntil of @vercel/functions. */
  waitUntil: (promise: Promise<unknown>) => void;
  /** crypto.randomUUID in production. */
  newCorrelationId: () => string;
  /** Milliseconds since the epoch. */
  now: () => number;
}

export interface VoiceTokenResult {
  response: Response;
  correlationId: string;
}

export async function handleVoiceTokenRequest(
  request: Request,
  deps: VoiceTokenHandlerDeps,
): Promise<VoiceTokenResult> {
  // D6: the id is always the server's; a client-sent X-Correlation-Id is never read.
  const correlationId = deps.newCorrelationId();
  const startedAt = deps.now();
  record(deps, { event: 'tbo.voz_inicio.start', correlationId });

  let outcome: ResponseOutcome;
  try {
    outcome = await decide(request, deps);
  } catch {
    // Any unexpected exception is answered with no detail: its message may hold a secret.
    outcome = 'internal_error';
  }
  const { response, status } = buildTokenResponse(outcome, correlationId);

  record(deps, {
    event: status === 200 ? 'tbo.voz_inicio.end' : 'tbo.voz_inicio.error',
    correlationId,
    outcome: responseCode(outcome),
    status,
    elapsedMs: deps.now() - startedAt,
  });
  handOverPush(deps);
  return { response, correlationId };
}

async function decide(request: Request, deps: VoiceTokenHandlerDeps): Promise<ResponseOutcome> {
  const { verdict } = await guardTokenRequest({
    method: request.method,
    declaredBodyLength: declaredBodyLength(request.headers.get('Content-Length')),
    body: request.body,
  });
  if (verdict !== 'accepted') return verdict;
  if (deps.config.mode !== 'ready') return 'unconfigured';
  const { sessionStartWindowSeconds, tokenExpirySeconds } = deps.config;
  return (await deps.tokenSource.issue({ sessionStartWindowSeconds, tokenExpirySeconds })).outcome;
}

/** null when the header is absent, NaN when it is not a decimal number. */
function declaredBodyLength(header: string | null): number | null {
  if (header === null) return null;
  const value = header.trim();
  return /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
}

/** Logging never blocks or changes the answer (REQ-0087): a failing sink is ignored. */
function record(deps: VoiceTokenHandlerDeps, event: TokenLogRecord): void {
  try {
    deps.logSink.record(event);
  } catch {
    // Fail-open by design.
  }
}

/** The push runs after the response, inside waitUntil; its failure never reaches the answer. */
function handOverPush(deps: VoiceTokenHandlerDeps): void {
  try {
    deps.waitUntil(deps.logSink.push().catch(() => undefined));
  } catch {
    // Fail-open by design.
  }
}
