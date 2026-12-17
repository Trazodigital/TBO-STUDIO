/**
 * Unit tests of the composition root of voice-token-handler (component
 * token-issuer), module src/api/voice-token.ts.
 *
 * @unit[voice-token-handler]
 *
 * Design: docs/design/token-issuer.md, unit voice-token-handler (composition
 * root `src.api.voice-token`), unit issuer-config (computed once at cold
 * start), unit gemini-token-source (client created once at module scope with
 * httpOptions {apiVersion: 'v1beta', timeout: 5000}, no retry option).
 * REQ-0201 (the port is wired to the configured adapter, no extra network
 * hop), ADR-0002, ADR-0008. Settings: docs/configuration.md.
 *
 * Assumptions (stated by the tester, judged by the reviewer):
 * - The module default-exports the Web-standard fetch handler of Vercel:
 *   `export default { fetch(request: Request): Promise<Response> }`.
 * - Only what leaves the component is replaced: the GoogleGenAI client of
 *   @google/genai and waitUntil of @vercel/functions; every other export of
 *   both packages stays real.
 * - "Start-up stops" is shown at the product's edge: with a required setting
 *   missing or invalid at cold start, the function answers 503
 *   voice_unavailable and Gemini is never called.
 * - Cold-start cost: the module graph is imported once in a beforeAll, outside
 *   every test, so the first test does not carry the one-time transform and
 *   load of src/api/voice-token.ts and its dependencies against the 0.5 s
 *   budget; each test still cold-starts a fresh instance (vi.resetModules()).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const create = vi.fn<(params: { config: Record<string, unknown> }) => Promise<unknown>>();
  const GoogleGenAI = vi.fn(function GoogleGenAIDouble(options: Record<string, unknown>) {
    void options;
    return { authTokens: { create } };
  });
  const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
  return { create, GoogleGenAI, waitUntil };
});

vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: mocks.GoogleGenAI,
}));

vi.mock('@vercel/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vercel/functions')>()),
  waitUntil: mocks.waitUntil,
}));

const KEY = 'example-gemini-api-key-not-real';
const WINDOW = 'GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS';
const EXPIRY = 'GEMINI_TOKEN_EXPIRY_SECONDS';
const ENDPOINT = 'https://tbo.example.test/api/voice-token';

type Env = Record<string, string | undefined>;

const VALID: Env = {
  GEMINI_API_KEY: KEY,
  [WINDOW]: '60',
  [EXPIRY]: '1800',
  LOKI_PUSH_URL: undefined,
  LOKI_USER: undefined,
  LOKI_TOKEN: undefined,
};

/** A cold start: fresh modules with the given environment. */
async function coldStart(overrides: Env = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries({ ...VALID, ...overrides })) {
    vi.stubEnv(name, value);
  }
  const module = (await import('../api/voice-token')) as unknown as {
    default: { fetch(request: Request): Promise<Response> };
  };
  return module.default;
}

const post = () => new Request(ENDPOINT, { method: 'POST' });

/**
 * Warm-up only: pays the one-time load of the module graph outside every test.
 * A failure here is left to each test's own cold start to report; the doubles
 * and the environment are cleared so no test sees the warm-up's calls.
 */
beforeAll(async () => {
  try {
    await coldStart();
  } catch {
    // Each test cold-starts again and reports the failure itself.
  }
  vi.unstubAllEnvs();
  mocks.create.mockReset();
  mocks.GoogleGenAI.mockClear();
  mocks.waitUntil.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mocks.create.mockReset();
  mocks.GoogleGenAI.mockClear();
  mocks.waitUntil.mockReset();
});

describe('voice-token composition root — wiring (REQ-0201)', () => {
  it('answers a POST with the credential the configured Gemini adapter issued', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    const response = await handler.fetch(post());
    expect([response.status, await response.json()]).toEqual([200, { token: 'auth_tokens/abc123' }]);
  });

  it('creates the Gemini client with the configured key, v1beta and a 5000 ms timeout', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    await handler.fetch(post());
    expect(mocks.GoogleGenAI.mock.calls[0]?.[0]).toMatchObject({
      apiKey: KEY,
      httpOptions: { apiVersion: 'v1beta', timeout: 5000 },
    });
  });

  it('sets no retry option on the Gemini client', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    await handler.fetch(post());
    const options = JSON.stringify(mocks.GoogleGenAI.mock.calls[0]?.[0] ?? {});
    expect(options.toLowerCase()).not.toContain('retry');
  });

  it('creates the Gemini client once per instance and calls it once per request', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    await handler.fetch(post());
    await handler.fetch(post());
    expect([mocks.GoogleGenAI.mock.calls.length, mocks.create.mock.calls.length]).toEqual([1, 2]);
  });

  it('adds no network hop of its own: no fetch leaves the function while issuing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    await handler.fetch(post());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('receives every HTTP method and answers a GET with its own 405', async () => {
    const handler = await coldStart();
    const response = await handler.fetch(new Request(ENDPOINT, { method: 'GET' }));
    expect([response.status, response.headers.get('allow')]).toEqual([405, 'POST']);
  });

  it('creates a correlation id of its own, a UUID, for each request', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    const ids = [
      (await handler.fetch(post())).headers.get('x-correlation-id'),
      (await handler.fetch(post())).headers.get('x-correlation-id'),
    ];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    expect([ids.every((id) => uuid.test(id ?? '')), ids[0] !== ids[1]]).toEqual([true, true]);
  });

  it('keeps the mode computed at cold start: a later change of the environment changes nothing', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart();
    vi.stubEnv('GEMINI_API_KEY', '');
    const response = await handler.fetch(post());
    expect(response.status).toBe(200);
  });
});

describe('voice-token composition root — start-up stops without a valid required setting', () => {
  const cases: [string, string, string | undefined][] = [
    ['GEMINI_API_KEY', 'missing', undefined],
    ['GEMINI_API_KEY', 'blank', '   '],
    [WINDOW, 'missing', undefined],
    [WINDOW, 'not an integer', 'abc'],
    [WINDOW, 'out of range', '0'],
    [WINDOW, 'greater than the expiry', '1801'],
    [EXPIRY, 'missing', undefined],
    [EXPIRY, 'not an integer', '1.5'],
    [EXPIRY, 'out of range', '86401'],
  ];

  /**
   * @env[GEMINI_API_KEY]
   * @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
   * @env[GEMINI_TOKEN_EXPIRY_SECONDS]
   */
  it.each(cases)('answers 503 voice_unavailable when %s is %s', async (name, _label, value) => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart({ [name]: value });
    const response = await handler.fetch(post());
    expect([response.status, await response.json()]).toEqual([503, { error: 'voice_unavailable' }]);
  });

  /**
   * @env[GEMINI_API_KEY]
   * @env[GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS]
   * @env[GEMINI_TOKEN_EXPIRY_SECONDS]
   */
  it.each(cases)('never calls Gemini when %s is %s', async (name, _label, value) => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart({ [name]: value });
    await handler.fetch(post());
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('stays ready, voice working, when the optional Loki settings are partial', async () => {
    mocks.create.mockResolvedValue({ name: 'auth_tokens/abc123' });
    const handler = await coldStart({ LOKI_PUSH_URL: 'https://logs-prod-000.grafana.net/loki/api/v1/push' });
    const response = await handler.fetch(post());
    expect(response.status).toBe(200);
  });

  it('uses explicit .js extensions on every relative runtime import for Node 24 ESM on Vercel (#51)', () => {
    const root = new URL('../..', import.meta.url).pathname;
    const files = [
      'api/voice-token.ts',
      'src/api/voice-token.ts',
      ...readdirSync(join(root, 'src/token-issuer'))
        .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
        .map((file) => `src/token-issuer/${file}`),
    ];
    const missing: string[] = [];
    for (const file of files) {
      const source = readFileSync(join(root, file), 'utf8');
      for (const match of source.matchAll(/^(?:import|export)\s+(?!type\b)[\s\S]*?from\s+['"](\.\.?\/[^'"]+)['"]/gm)) {
        if (!match[1].endsWith('.js')) missing.push(`${file}: ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
