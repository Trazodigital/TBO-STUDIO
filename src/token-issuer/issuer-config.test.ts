// @unit[issuer-config]
// Unit tests of issuer-config (docs/design/token-issuer.md), written before the code.
// Requirements: REQ-0086 (configured window, no one-minute default), REQ-0087 and
// REQ-0198 (a missing Loki never makes the mode unconfigured). ADR-0009.
import { describe, expect, it } from 'vitest';
import { readIssuerConfig } from './issuer-config';

const KEY = 'example-gemini-api-key-not-real';

function env(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const base: Record<string, string | undefined> = {
    GEMINI_API_KEY: KEY,
    GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '60',
    GEMINI_TOKEN_EXPIRY_SECONDS: '1800',
  };
  const merged = { ...base, ...overrides };
  for (const name of Object.keys(merged)) {
    if (merged[name] === undefined) delete merged[name];
  }
  return merged as NodeJS.ProcessEnv;
}

const LOKI = {
  LOKI_PUSH_URL: 'https://logs-prod-000.grafana.net/loki/api/v1/push',
  LOKI_USER: '123456',
  LOKI_TOKEN: 'example-loki-token-not-real',
};

describe('issuer-config — ready mode (REQ-0086 happy)', () => {
  // @unit[issuer-config]
  it('is ready with the key and both configured windows when every required setting is valid', () => {
    expect(readIssuerConfig(env())).toEqual({
      mode: 'ready',
      geminiApiKey: KEY,
      sessionStartWindowSeconds: 60,
      tokenExpirySeconds: 1800,
      loki: null,
    });
  });

  // @unit[issuer-config]
  it('uses the configured windows as given, never a one-minute value of its own', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '300', GEMINI_TOKEN_EXPIRY_SECONDS: '900' }),
    );
    expect(config).toMatchObject({ mode: 'ready', sessionStartWindowSeconds: 300, tokenExpirySeconds: 900 });
  });
});

describe('issuer-config — GEMINI_API_KEY', () => {
  // @unit[issuer-config] @env[GEMINI_API_KEY]
  it('stops at start-up (unconfigured) when GEMINI_API_KEY is missing', () => {
    expect(readIssuerConfig(env({ GEMINI_API_KEY: undefined })).mode).toBe('unconfigured');
  });

  // @unit[issuer-config] @env[GEMINI_API_KEY]
  it('stops at start-up (unconfigured) when GEMINI_API_KEY is blank', () => {
    expect(readIssuerConfig(env({ GEMINI_API_KEY: '   ' })).mode).toBe('unconfigured');
  });
});

describe('issuer-config — GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS', () => {
  // @unit[issuer-config] @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
  it('stops at start-up when the session start window is missing, with no default (ADR-0009)', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: undefined })).mode).toBe('unconfigured');
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
  it.each(['abc', '1.5', '0x3C', ''])(
    'stops at start-up when the session start window is not a decimal integer (%j)',
    (value) => {
      expect(readIssuerConfig(env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: value })).mode).toBe('unconfigured');
    },
  );

  // @unit[issuer-config]
  it('accepts the minimum session start window, 1 s', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '1' }))).toMatchObject({
      mode: 'ready',
      sessionStartWindowSeconds: 1,
    });
  });

  // @unit[issuer-config]
  it('accepts the maximum session start window, 86400 s, when the expiry is also 86400 s', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '86400', GEMINI_TOKEN_EXPIRY_SECONDS: '86400' }),
    );
    expect(config).toMatchObject({ mode: 'ready', sessionStartWindowSeconds: 86400 });
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
  it('rejects a session start window just below the range, 0 s (unconfigured)', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '0' })).mode).toBe('unconfigured');
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
  it('rejects a session start window just above the range, 86401 s (unconfigured)', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '86401', GEMINI_TOKEN_EXPIRY_SECONDS: '86400' }),
    );
    expect(config.mode).toBe('unconfigured');
  });
});

describe('issuer-config — GEMINI_TOKEN_EXPIRY_SECONDS', () => {
  // @unit[issuer-config] @env[GEMINI_TOKEN_EXPIRY_SECONDS]
  it('stops at start-up when the token expiry is missing, with no default (ADR-0009)', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_EXPIRY_SECONDS: undefined })).mode).toBe('unconfigured');
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_EXPIRY_SECONDS]
  it.each(['abc', '1.5', '0x3C', ''])(
    'stops at start-up when the token expiry is not a decimal integer (%j)',
    (value) => {
      expect(readIssuerConfig(env({ GEMINI_TOKEN_EXPIRY_SECONDS: value })).mode).toBe('unconfigured');
    },
  );

  // @unit[issuer-config]
  it('accepts the minimum token expiry, 1 s, with a 1 s session start window', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '1', GEMINI_TOKEN_EXPIRY_SECONDS: '1' }),
    );
    expect(config).toMatchObject({ mode: 'ready', tokenExpirySeconds: 1 });
  });

  // @unit[issuer-config]
  it('accepts the maximum token expiry, 86400 s', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_EXPIRY_SECONDS: '86400' }))).toMatchObject({
      mode: 'ready',
      tokenExpirySeconds: 86400,
    });
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_EXPIRY_SECONDS]
  it('rejects a token expiry just below the range, 0 s (unconfigured)', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_EXPIRY_SECONDS: '0' })).mode).toBe('unconfigured');
  });

  // @unit[issuer-config] @env[GEMINI_TOKEN_EXPIRY_SECONDS]
  it('rejects a token expiry just above the range, 86401 s (unconfigured)', () => {
    expect(readIssuerConfig(env({ GEMINI_TOKEN_EXPIRY_SECONDS: '86401' })).mode).toBe('unconfigured');
  });
});

describe('issuer-config — invariant session start window <= token expiry', () => {
  // @unit[issuer-config] @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
  it('is unconfigured, never clamped, when the session start window outlives the expiry', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '1801', GEMINI_TOKEN_EXPIRY_SECONDS: '1800' }),
    );
    expect(config.mode).toBe('unconfigured');
  });

  // @unit[issuer-config]
  it('is ready when the session start window equals the expiry', () => {
    const config = readIssuerConfig(
      env({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '1800', GEMINI_TOKEN_EXPIRY_SECONDS: '1800' }),
    );
    expect(config).toMatchObject({ mode: 'ready', sessionStartWindowSeconds: 1800, tokenExpirySeconds: 1800 });
  });
});

describe('issuer-config — optional Loki settings (REQ-0087, REQ-0198)', () => {
  // @unit[issuer-config]
  it('gives the Loki settings when all three are complete and valid', () => {
    expect(readIssuerConfig(env(LOKI)).loki).toEqual({
      pushUrl: LOKI.LOKI_PUSH_URL,
      user: LOKI.LOKI_USER,
      token: LOKI.LOKI_TOKEN,
    });
  });

  // @unit[issuer-config]
  it('stays ready with no Loki settings when none of the three is set', () => {
    expect(readIssuerConfig(env())).toMatchObject({ mode: 'ready', loki: null });
  });

  /**
   * Partial Loki settings give null and never change the mode: a logging gap must
   * not become an authorization error (REQ-0087, REQ-0198).
   */
  // @unit[issuer-config]
  it.each(['LOKI_PUSH_URL', 'LOKI_USER', 'LOKI_TOKEN'])(
    'stays ready with no Loki settings when %s is missing',
    (name) => {
      expect(readIssuerConfig(env({ ...LOKI, [name]: undefined }))).toMatchObject({ mode: 'ready', loki: null });
    },
  );

  /**
   * Assumption: "invalid" Loki settings, per docs/configuration.md, are a push URL
   * that is not https:// or a blank user or token.
   */
  // @unit[issuer-config]
  it.each([
    ['LOKI_PUSH_URL', 'http://logs-prod-000.grafana.net/loki/api/v1/push'],
    ['LOKI_PUSH_URL', 'not a url'],
    ['LOKI_USER', '  '],
    ['LOKI_TOKEN', '  '],
  ])('stays ready with no Loki settings when %s is invalid (%j)', (name, value) => {
    expect(readIssuerConfig(env({ ...LOKI, [name]: value }))).toMatchObject({ mode: 'ready', loki: null });
  });
});
