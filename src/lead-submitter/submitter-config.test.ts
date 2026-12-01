// @unit[submitter-config]
// Unit tests of submitter-config (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0147, REQ-0196 (delivery goes to the configured destination),
// REQ-0078 (a missing Loki never makes the mode unconfigured). ADR-0013.
// Settings: docs/configuration.md. Threat validated-delivery S (https only, fail-closed).
import { describe, expect, it } from 'vitest';
import { readSubmitterConfig } from './submitter-config';

const WEBHOOK = 'https://script.google.com/macros/s/example-deployment-id-not-real/exec';
const SECRET = 'example-lead-webhook-secret-not-real';

function env(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const merged: Record<string, string | undefined> = {
    LEAD_WEBHOOK_URL: WEBHOOK,
    LEAD_WEBHOOK_SECRET: SECRET,
    ...overrides,
  };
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

describe('submitter-config — ready mode (REQ-0147, REQ-0196)', () => {
  // @unit[submitter-config]
  it('is ready with the configured webhook URL and secret when both settings are valid', () => {
    const config = readSubmitterConfig(env());
    expect(
      config.mode === 'ready'
        ? [config.webhookUrl instanceof URL, config.webhookUrl.href, config.webhookSecret, config.loki]
        : config.mode,
    ).toEqual([true, WEBHOOK, SECRET, null]);
  });

  // @unit[submitter-config]
  it('uses whatever destination is configured, never one of its own', () => {
    const other = 'https://hooks.example.test/lead?deployment=2';
    const config = readSubmitterConfig(env({ LEAD_WEBHOOK_URL: other }));
    expect(config.mode === 'ready' ? config.webhookUrl.href : config.mode).toBe(other);
  });

  /** "the result is read-only". */
  // @unit[submitter-config]
  it('gives a read-only (frozen) result', () => {
    const config = readSubmitterConfig(env());
    expect([config.mode, Object.isFrozen(config)]).toEqual(['ready', true]);
  });
});

describe('submitter-config — LEAD_WEBHOOK_URL (https only, fail-closed)', () => {
  // @unit[submitter-config] @env[LEAD_WEBHOOK_URL] @security[outbound-calls]
  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '   '],
    ['unparsable', 'not a url'],
    ['relative', '/macros/s/x/exec'],
    ['http', 'http://script.google.com/macros/s/example-deployment-id-not-real/exec'],
    ['ftp', 'ftp://script.google.com/exec'],
    ['javascript', 'javascript:alert(1)'],
  ])('stops at start-up (unconfigured) when LEAD_WEBHOOK_URL is %s', (_label, value) => {
    expect(readSubmitterConfig(env({ LEAD_WEBHOOK_URL: value })).mode).toBe('unconfigured');
  });
});

describe('submitter-config — LEAD_WEBHOOK_SECRET (ADR-0013)', () => {
  // @unit[submitter-config] @env[LEAD_WEBHOOK_SECRET]
  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '   '],
    ['only line breaks and tabs', '\n\t'],
  ])('stops at start-up (unconfigured) when LEAD_WEBHOOK_SECRET is %s', (_label, value) => {
    expect(readSubmitterConfig(env({ LEAD_WEBHOOK_SECRET: value })).mode).toBe('unconfigured');
  });
});

describe('submitter-config — the reason, by name only', () => {
  /**
   * Assumption: as in token-issuer's issuer-config, the unconfigured result carries a
   * `reason` naming the setting that failed, which is what gets logged at cold start.
   */
  // @unit[submitter-config] @env[LEAD_WEBHOOK_URL]
  it('names LEAD_WEBHOOK_URL as the reason when the URL is invalid', () => {
    const config = readSubmitterConfig(env({ LEAD_WEBHOOK_URL: 'http://insecure.example.test/hook' }));
    expect(config.mode === 'unconfigured' ? config.reason.includes('LEAD_WEBHOOK_URL') : config.mode).toBe(true);
  });

  // @unit[submitter-config] @env[LEAD_WEBHOOK_SECRET]
  it('names LEAD_WEBHOOK_SECRET as the reason when the secret is blank', () => {
    const config = readSubmitterConfig(env({ LEAD_WEBHOOK_SECRET: ' ' }));
    expect(config.mode === 'unconfigured' ? config.reason.includes('LEAD_WEBHOOK_SECRET') : config.mode).toBe(true);
  });

  /** The reason is logged by name of the setting only, never its value. */
  // @unit[submitter-config] @env[LEAD_WEBHOOK_URL] @security[stored-data]
  it('never carries the value of a setting in the unconfigured result', () => {
    const config = readSubmitterConfig(
      env({ LEAD_WEBHOOK_URL: 'http://CANARY-HOST-4e2a.example.test/hook', LEAD_WEBHOOK_SECRET: 'CANARY-SECRET-77b1' }),
    );
    expect([config.mode, JSON.stringify(config).includes('CANARY')]).toEqual(['unconfigured', false]);
  });
});

describe('submitter-config — optional Loki settings (REQ-0078)', () => {
  // @unit[submitter-config]
  it('gives the Loki settings when all three are complete and valid', () => {
    expect(readSubmitterConfig(env(LOKI)).loki).toEqual({
      pushUrl: LOKI.LOKI_PUSH_URL,
      user: LOKI.LOKI_USER,
      token: LOKI.LOKI_TOKEN,
    });
  });

  // @unit[submitter-config]
  it('stays ready with no Loki settings when none of the three is set', () => {
    expect(readSubmitterConfig(env())).toMatchObject({ mode: 'ready', loki: null });
  });

  // @unit[submitter-config]
  it.each(['LOKI_PUSH_URL', 'LOKI_USER', 'LOKI_TOKEN'])(
    'stays ready with no Loki settings when %s is missing',
    (name) => {
      expect(readSubmitterConfig(env({ ...LOKI, [name]: undefined }))).toMatchObject({ mode: 'ready', loki: null });
    },
  );

  /** Invalid, per docs/configuration.md: a push URL that is not https://, or a blank user or token. */
  // @unit[submitter-config]
  it.each([
    ['LOKI_PUSH_URL', 'http://logs-prod-000.grafana.net/loki/api/v1/push'],
    ['LOKI_PUSH_URL', 'not a url'],
    ['LOKI_USER', '  '],
    ['LOKI_TOKEN', '  '],
  ])('stays ready with no Loki settings when %s is invalid (%j)', (name, value) => {
    expect(readSubmitterConfig(env({ ...LOKI, [name]: value }))).toMatchObject({ mode: 'ready', loki: null });
  });
});
