// @unit[voice-token-handler]
// Stub generated from docs/design/token-issuer.md, unit voice-token-handler.
// Runs one credential request in order (guard, configuration, issuance,
// response) and hands its log events to the sink after the response.
// The composition root src/api/voice-token.ts wires the real adapters.

import type { IssuerConfig } from './issuer-config';
import type { GeminiTokenSource } from './gemini-token-source';
import type { TokenLogSink } from './token-log-sink';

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
  void request;
  void deps;
  return null as never;
}
