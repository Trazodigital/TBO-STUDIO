// @unit[gemini-token-source]
// Stub generated from docs/design/token-issuer.md, unit gemini-token-source.
// Requests one single-use ephemeral token from Gemini with one call bounded at
// 5000 ms and classifies the outcome without exposing the key.

import type { LiveConnectConstraints } from './voice-session-constraints';

export interface CredentialWindows {
  /** Seconds, 1..86400. */
  sessionStartWindowSeconds: number;
  /** Seconds, 1..86400. */
  tokenExpirySeconds: number;
}

export interface AuthTokenRequest {
  config: {
    uses: number;
    expireTime: string;
    newSessionExpireTime: string;
    liveConnectConstraints: LiveConnectConstraints;
  };
}

/** The part of the GoogleGenAI client this unit uses: client.authTokens. */
export interface AuthTokensPort {
  create(params: AuthTokenRequest): Promise<{ name?: string }>;
}

export interface GeminiTokenSourceDeps {
  authTokens: AuthTokensPort;
  /** Milliseconds since the epoch. */
  now: () => number;
}

export type IssuanceOutcome =
  | { kind: 'issued'; token: string }
  | { kind: 'busy' | 'timeout' | 'failed' };

export interface IssuanceResult {
  outcome: IssuanceOutcome;
  /** Milliseconds, 0..5000. */
  upstreamWaitMs: number;
}

export interface GeminiTokenSource {
  issue(windows: CredentialWindows): Promise<IssuanceResult>;
}

export interface GeminiClientOptions {
  apiKey: string;
  httpOptions: { apiVersion: string; timeout: number };
}

/** Options the GoogleGenAI client is built with, once, at module scope. */
export function geminiClientOptions(apiKey: string): GeminiClientOptions {
  void apiKey;
  return null as never;
}

export function createGeminiTokenSource(deps: GeminiTokenSourceDeps): GeminiTokenSource {
  void deps;
  return null as never;
}
