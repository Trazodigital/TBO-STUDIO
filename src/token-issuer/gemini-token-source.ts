// @unit[gemini-token-source] @sdoc[REQ-0193] @sdoc[REQ-0150] @sdoc[REQ-0086]
// Requests one single-use ephemeral token from Gemini with one call bounded at
// 5000 ms and classifies the outcome without exposing the key
// (docs/design/token-issuer.md, ADR-0002, ADR-0008, ADR-0010).

import { ApiError } from '@google/genai';
import { buildLiveConnectConstraints, type LiveConnectConstraints } from './voice-session-constraints.js';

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

export type IssuanceOutcome = { kind: 'issued'; token: string } | { kind: 'busy' | 'timeout' | 'failed' };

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

/** ADR-0008: the whole upstream wait; the SDK applies it per attempt and retries nothing by default. */
const UPSTREAM_TIMEOUT_MS = 5000;
const MAX_WINDOW_SECONDS = 86400;

/** Options the GoogleGenAI client is built with, once, at module scope. No retry option is set. */
export function geminiClientOptions(apiKey: string): GeminiClientOptions {
  return { apiKey, httpOptions: { apiVersion: 'v1beta', timeout: UPSTREAM_TIMEOUT_MS } };
}

export function createGeminiTokenSource(deps: GeminiTokenSourceDeps): GeminiTokenSource {
  return {
    async issue(windows) {
      if (!isWindow(windows.sessionStartWindowSeconds) || !isWindow(windows.tokenExpirySeconds)) {
        return { outcome: { kind: 'failed' }, upstreamWaitMs: 0 };
      }
      const startedAt = deps.now();
      const request: AuthTokenRequest = {
        config: {
          uses: 1,
          expireTime: secondsFrom(startedAt, windows.tokenExpirySeconds),
          newSessionExpireTime: secondsFrom(startedAt, windows.sessionStartWindowSeconds),
          liveConnectConstraints: buildLiveConnectConstraints(),
        },
      };
      let outcome: IssuanceOutcome;
      try {
        outcome = classifyToken(await deps.authTokens.create(request));
      } catch (error) {
        outcome = classifyError(error);
      }
      return { outcome, upstreamWaitMs: deps.now() - startedAt };
    },
  };
}

function isWindow(seconds: number): boolean {
  return Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_WINDOW_SECONDS;
}

function secondsFrom(epochMs: number, seconds: number): string {
  return new Date(epochMs + seconds * 1000).toISOString();
}

function classifyToken(token: { name?: unknown } | null | undefined): IssuanceOutcome {
  const name = token?.name;
  return typeof name === 'string' && name.trim() !== '' ? { kind: 'issued', token: name } : { kind: 'failed' };
}

/** Each case apart, none guessed; the SDK's message is never copied, so the key cannot travel in it. */
function classifyError(error: unknown): IssuanceOutcome {
  if (error instanceof ApiError && error.status === 429) return { kind: 'busy' };
  // Assumption (D4, to verify in integration): the SDK reports its 5000 ms timeout as an AbortError.
  if (error instanceof Error && error.name === 'AbortError') return { kind: 'timeout' };
  return { kind: 'failed' };
}
