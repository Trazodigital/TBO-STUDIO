// @unit[submitter-config] @sdoc[REQ-0147] @sdoc[REQ-0196] @sdoc[REQ-0078]
// Reads and validates the settings once at cold start and decides the mode,
// ready or unconfigured (docs/design/lead-submitter.md, ADR-0013). The result
// is frozen, read-only.

export interface LokiSettings {
  pushUrl: string;
  user: string;
  token: string;
}

/** The name of the first required setting found missing or invalid, never its value. */
export type UnconfiguredReason = 'LEAD_WEBHOOK_URL' | 'LEAD_WEBHOOK_SECRET';

export type SubmitterConfig =
  | { mode: 'ready'; webhookUrl: URL; webhookSecret: string; loki: LokiSettings | null }
  | { mode: 'unconfigured'; reason: string; loki: LokiSettings | null };

export function readSubmitterConfig(environment: NodeJS.ProcessEnv): SubmitterConfig {
  const loki = readLokiSettings(environment);
  const unconfigured = (reason: UnconfiguredReason): SubmitterConfig =>
    Object.freeze({ mode: 'unconfigured', reason, loki });

  // Fail-closed: a missing, unparsable or non-https URL never reaches delivery (threat validated-delivery S).
  const webhookUrl = parseHttpsUrl(environment.LEAD_WEBHOOK_URL);
  if (webhookUrl === null) return unconfigured('LEAD_WEBHOOK_URL');

  const webhookSecret = environment.LEAD_WEBHOOK_SECRET;
  if (webhookSecret === undefined || webhookSecret.trim() === '') return unconfigured('LEAD_WEBHOOK_SECRET');

  return Object.freeze({ mode: 'ready', webhookUrl, webhookSecret, loki });
}

/** All three or none, as token-issuer's issuer-config: absent, partial or invalid give null and never change the mode. */
function readLokiSettings(environment: NodeJS.ProcessEnv): LokiSettings | null {
  const pushUrl = environment.LOKI_PUSH_URL;
  const user = environment.LOKI_USER;
  const token = environment.LOKI_TOKEN;
  if (pushUrl === undefined || user === undefined || token === undefined) return null;
  if (parseHttpsUrl(pushUrl) === null || user.trim() === '' || token.trim() === '') return null;
  return Object.freeze({ pushUrl, user, token });
}

function parseHttpsUrl(value: string | undefined): URL | null {
  if (value === undefined) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}
