// @unit[issuer-config] @sdoc[REQ-0086]
// Reads and validates the settings once at cold start and decides the mode
// (docs/design/token-issuer.md, ADR-0009). The result is frozen, read-only.

export interface LokiSettings {
  pushUrl: string;
  user: string;
  token: string;
}

/** The name of the first required setting found missing or invalid, never its value. */
export type UnconfiguredReason =
  | 'GEMINI_API_KEY'
  | 'GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS'
  | 'GEMINI_TOKEN_EXPIRY_SECONDS';

export type IssuerConfig =
  | {
      mode: 'ready';
      geminiApiKey: string;
      /** Seconds, 1..86400. */
      sessionStartWindowSeconds: number;
      /** Seconds, 1..86400, never smaller than the session start window. */
      tokenExpirySeconds: number;
      loki: LokiSettings | null;
    }
  | {
      mode: 'unconfigured';
      reason?: UnconfiguredReason;
      loki: LokiSettings | null;
    };

/** D2: a product-side sanity bound for both windows, one day. */
const MAX_WINDOW_SECONDS = 86400;
const DECIMAL_INTEGER = /^[0-9]+$/;

export function readIssuerConfig(environment: NodeJS.ProcessEnv): IssuerConfig {
  const loki = readLokiSettings(environment);
  const unconfigured = (reason: UnconfiguredReason): IssuerConfig => Object.freeze({ mode: 'unconfigured', reason, loki });

  const geminiApiKey = environment.GEMINI_API_KEY;
  if (geminiApiKey === undefined || geminiApiKey.trim() === '') return unconfigured('GEMINI_API_KEY');

  const sessionStartWindowSeconds = readWindow(environment.GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS);
  if (sessionStartWindowSeconds === null) return unconfigured('GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS');

  const tokenExpirySeconds = readWindow(environment.GEMINI_TOKEN_EXPIRY_SECONDS);
  if (tokenExpirySeconds === null) return unconfigured('GEMINI_TOKEN_EXPIRY_SECONDS');

  // Invariant: a start window that outlives the credential is a configuration error, never clamped.
  if (sessionStartWindowSeconds > tokenExpirySeconds) return unconfigured('GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS');

  return Object.freeze({ mode: 'ready', geminiApiKey, sessionStartWindowSeconds, tokenExpirySeconds, loki });
}

/** A decimal integer in 1..86400, with no default; anything else is null. */
function readWindow(raw: string | undefined): number | null {
  if (raw === undefined || !DECIMAL_INTEGER.test(raw)) return null;
  const seconds = Number(raw);
  return seconds >= 1 && seconds <= MAX_WINDOW_SECONDS ? seconds : null;
}

/** All three or none: absent, partial or invalid settings give null and never change the mode. */
function readLokiSettings(environment: NodeJS.ProcessEnv): LokiSettings | null {
  const pushUrl = environment.LOKI_PUSH_URL;
  const user = environment.LOKI_USER;
  const token = environment.LOKI_TOKEN;
  if (pushUrl === undefined || user === undefined || token === undefined) return null;
  if (!isHttpsUrl(pushUrl) || user.trim() === '' || token.trim() === '') return null;
  return Object.freeze({ pushUrl, user, token });
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
