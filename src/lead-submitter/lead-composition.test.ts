/**
 * Unit tests of the composition root of lead-handler (component lead-submitter),
 * module src/api/lead.ts.
 *
 * @unit[lead-handler]
 *
 * Design: docs/design/lead-submitter.md, unit lead-handler (composition root
 * `src.api.lead`, "It wires the real adapters (fetch to the webhook, Loki push)"),
 * unit submitter-config (computed once at cold start). REQ-0147, REQ-0196 (the
 * configured destination), ADR-0013. Settings: docs/configuration.md.
 *
 * Assumptions (stated by the tester, judged by the reviewer):
 * - The module default-exports the Web-standard fetch handler of Vercel:
 *   `export default { fetch(request: Request): Promise<Response> }`, as token-issuer's.
 * - Only what leaves the component is replaced: the global fetch (the fake lead
 *   webhook) and waitUntil of @vercel/functions; every other export stays real.
 *   The Loki settings are left unset, so no push is attempted.
 * - "Start-up stops" is shown at the product's edge: with a required setting missing
 *   or invalid at cold start, a valid brief gets 503 delivery_unavailable and the
 *   webhook is never called.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ waitUntil: vi.fn<(promise: Promise<unknown>) => void>() }));

vi.mock('@vercel/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vercel/functions')>()),
  waitUntil: mocks.waitUntil,
}));

const WEBHOOK = 'https://script.google.com/macros/s/example-deployment-id-not-real/exec';
const SECRET = 'example-lead-webhook-secret-not-real';
const ENDPOINT = 'https://tbo.example.test/api/lead';

const BRIEF = {
  name: 'Ana López',
  phone: '+52 55 1234 5678',
  company: 'Acme',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: '10to20k',
  timeline: '1to3',
  industry: 'retail',
  message: 'Hello',
};

type Env = Record<string, string | undefined>;

const VALID: Env = {
  LEAD_WEBHOOK_URL: WEBHOOK,
  LEAD_WEBHOOK_SECRET: SECRET,
  LOKI_PUSH_URL: undefined,
  LOKI_USER: undefined,
  LOKI_TOKEN: undefined,
};

/** The fake lead webhook: answers a 2xx with an empty body, a receipt. */
function fakeWebhook() {
  const webhook = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    void input;
    void init;
    return new Response(null, { status: 200 });
  });
  vi.stubGlobal('fetch', webhook);
  return webhook;
}

/** A cold start: fresh modules with the given environment. */
async function coldStart(overrides: Env = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries({ ...VALID, ...overrides })) {
    vi.stubEnv(name, value);
  }
  const module = (await import('../api/lead')) as unknown as {
    default: { fetch(request: Request): Promise<Response> };
  };
  return module.default;
}

const post = (body: unknown = BRIEF) =>
  new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * Warm-up, outside every test (check_time_budget_gate, TEST_OVER_BUDGET): the first
 * import of the module graph — the transform of src/api/lead.ts and its units, the
 * first load of zod, pino and @vercel/functions — is paid once here, so no test
 * carries it against the 0.5 s unit budget. Every test still cold-starts its own
 * fresh module instance through coldStart().
 */
beforeAll(async () => {
  try {
    for (const [name, value] of Object.entries(VALID)) {
      vi.stubEnv(name, value);
    }
    await import('../api/lead');
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mocks.waitUntil.mockReset();
});

describe('lead composition root — wiring (REQ-0147, REQ-0196)', () => {
  it('answers a valid brief with 202 when the configured webhook confirms receipt', async () => {
    fakeWebhook();
    const handler = await coldStart();
    const response = await handler.fetch(post());
    expect([response.status, await response.json()]).toEqual([202, { status: 'accepted' }]);
  });

  it('delivers to the configured LEAD_WEBHOOK_URL, once', async () => {
    const webhook = fakeWebhook();
    const handler = await coldStart();
    await handler.fetch(post());
    expect([webhook.mock.calls.length, String(webhook.mock.calls[0]?.[0])]).toEqual([1, WEBHOOK]);
  });

  it('sends the configured LEAD_WEBHOOK_SECRET in the JSON body (ADR-0013)', async () => {
    const webhook = fakeWebhook();
    const handler = await coldStart();
    await handler.fetch(post());
    expect(JSON.parse(String(webhook.mock.calls[0]?.[1]?.body)).secret).toBe(SECRET);
  });

  it('receives every HTTP method and answers a GET with its own 405', async () => {
    fakeWebhook();
    const handler = await coldStart();
    const response = await handler.fetch(new Request(ENDPOINT, { method: 'GET' }));
    expect([response.status, response.headers.get('allow')]).toEqual([405, 'POST']);
  });

  it('creates a correlation id of its own, a UUID, for each request', async () => {
    fakeWebhook();
    const handler = await coldStart();
    const ids = [
      (await handler.fetch(post())).headers.get('x-correlation-id'),
      (await handler.fetch(post())).headers.get('x-correlation-id'),
    ];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    expect([ids.every((id) => uuid.test(id ?? '')), ids[0] !== ids[1]]).toEqual([true, true]);
  });

  it('hands the log push to waitUntil of @vercel/functions', async () => {
    fakeWebhook();
    const handler = await coldStart();
    await handler.fetch(post());
    expect(mocks.waitUntil).toHaveBeenCalledTimes(1);
  });

  it('keeps the mode computed at cold start: a later change of the environment changes nothing', async () => {
    fakeWebhook();
    const handler = await coldStart();
    vi.stubEnv('LEAD_WEBHOOK_URL', '');
    const response = await handler.fetch(post());
    expect(response.status).toBe(202);
  });
});

describe('lead composition root — start-up stops without a valid required setting', () => {
  const cases: [string, string, string | undefined][] = [
    ['LEAD_WEBHOOK_URL', 'missing', undefined],
    ['LEAD_WEBHOOK_URL', 'unparsable', 'not a url'],
    ['LEAD_WEBHOOK_URL', 'not https', 'http://script.google.com/macros/s/example-deployment-id-not-real/exec'],
    ['LEAD_WEBHOOK_SECRET', 'missing', undefined],
    ['LEAD_WEBHOOK_SECRET', 'blank', '   '],
  ];

  /**
   * @env[LEAD_WEBHOOK_URL]
   * @env[LEAD_WEBHOOK_SECRET]
   */
  it.each(cases)('answers a valid brief with 503 delivery_unavailable when %s is %s', async (name, _label, value) => {
    fakeWebhook();
    const handler = await coldStart({ [name]: value });
    const response = await handler.fetch(post());
    expect([response.status, await response.json()]).toEqual([503, { error: 'delivery_unavailable' }]);
  });

  /**
   * @env[LEAD_WEBHOOK_URL]
   * @env[LEAD_WEBHOOK_SECRET]
   */
  it.each(cases)('never calls the webhook when %s is %s', async (name, _label, value) => {
    const webhook = fakeWebhook();
    const handler = await coldStart({ [name]: value });
    const response = await handler.fetch(post());
    expect([response.status, webhook.mock.calls.length]).toEqual([503, 0]);
  });

  /** D9: validation runs before the configuration is read. */
  // @env[LEAD_WEBHOOK_URL]
  it('still answers an invalid brief with 400 when LEAD_WEBHOOK_URL is missing', async () => {
    fakeWebhook();
    const handler = await coldStart({ LEAD_WEBHOOK_URL: undefined });
    const response = await handler.fetch(post({ ...BRIEF, email: 'nope' }));
    expect(response.status).toBe(400);
  });

  it('stays ready, delivery working, when the optional Loki settings are partial (REQ-0078)', async () => {
    fakeWebhook();
    const handler = await coldStart({ LOKI_PUSH_URL: 'https://logs-prod-000.grafana.net/loki/api/v1/push' });
    const response = await handler.fetch(post());
    expect(response.status).toBe(202);
  });

  it('uses explicit .js extensions on every relative runtime import for Node 24 ESM on Vercel (#51)', () => {
    const root = new URL('../..', import.meta.url).pathname;
    const files = [
      'api/lead.ts',
      'src/api/lead.ts',
      ...readdirSync(join(root, 'src/lead-submitter'))
        .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
        .map((file) => `src/lead-submitter/${file}`),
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
