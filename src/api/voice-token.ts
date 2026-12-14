// Composition root of token-issuer (architecture composition_root src.api.voice-token):
// it only creates the concrete adapters and wires them into voice-token-handler.
// Settings are read once, at cold start; the mode never changes afterwards.

import { GoogleGenAI, type CreateAuthTokenParameters } from '@google/genai';
import { getDeadline, waitUntil } from '@vercel/functions';
import { pino } from 'pino';
import {
  createGeminiTokenSource,
  geminiClientOptions,
  type AuthTokensPort,
} from '../token-issuer/gemini-token-source.js';
import { readIssuerConfig } from '../token-issuer/issuer-config.js';
import { createTokenLogSink } from '../token-issuer/token-log-sink.js';
import { handleVoiceTokenRequest } from '../token-issuer/voice-token-handler.js';

const config = readIssuerConfig({
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: process.env.GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS,
  GEMINI_TOKEN_EXPIRY_SECONDS: process.env.GEMINI_TOKEN_EXPIRY_SECONDS,
  LOKI_PUSH_URL: process.env.LOKI_PUSH_URL,
  LOKI_USER: process.env.LOKI_USER,
  LOKI_TOKEN: process.env.LOKI_TOKEN,
});

/** Assumption (D5): with no deadline known (outside Vercel), the time left is the 10 s maxDuration. */
const MAX_DURATION_MS = 10000;

// The GoogleGenAI client exists only in ready mode, once per instance; unconfigured never calls Gemini.
const authTokens: AuthTokensPort =
  config.mode === 'ready'
    ? adaptAuthTokens(new GoogleGenAI(geminiClientOptions(config.geminiApiKey)))
    : { create: () => Promise.reject(new Error('unconfigured')) };

const tokenSource = createGeminiTokenSource({ authTokens, now: Date.now });

if (config.mode === 'unconfigured') {
  // Logged once at cold start, by the setting's name only, never its value.
  pino({ base: undefined }).error({ component: 'token-issuer', code: 'unconfigured', setting: config.reason });
}

function adaptAuthTokens(client: GoogleGenAI): AuthTokensPort {
  return { create: (params) => client.authTokens.create(params as CreateAuthTokenParameters) };
}

function timeLeftMs(): number {
  const deadline = getDeadline();
  return deadline === undefined ? MAX_DURATION_MS : deadline.getTime() - Date.now();
}

export default {
  async fetch(request: Request): Promise<Response> {
    const logSink = createTokenLogSink({
      loki: config.loki,
      destination: process.stdout,
      fetch: (input, init) => fetch(input, init),
      now: Date.now,
      timeLeftMs,
      abortAfter: (ms) => AbortSignal.timeout(ms),
    });
    const { response } = await handleVoiceTokenRequest(request, {
      config,
      tokenSource,
      logSink,
      waitUntil,
      newCorrelationId: () => crypto.randomUUID(),
      now: Date.now,
    });
    return response;
  },
};
