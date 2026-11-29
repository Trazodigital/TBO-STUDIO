// @unit[submitter-config]
// Stub generated from docs/design/lead-submitter.md (unit submitter-config):
// the signature from its inputs and outputs and a default return, nothing else.

export interface LokiSettings {
  pushUrl: string;
  user: string;
  token: string;
}

export type SubmitterConfig =
  | { mode: 'ready'; webhookUrl: URL; webhookSecret: string; loki: LokiSettings | null }
  | { mode: 'unconfigured'; reason: string; loki: LokiSettings | null };

export function readSubmitterConfig(environment: NodeJS.ProcessEnv): SubmitterConfig {
  void environment;
  return null as unknown as SubmitterConfig;
}
