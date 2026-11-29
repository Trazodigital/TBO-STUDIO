// @unit[issuer-config]
// Stub generated from docs/design/token-issuer.md, unit issuer-config.
// Reads and validates the settings once at cold start and decides the mode.

export interface LokiSettings {
  pushUrl: string;
  user: string;
  token: string;
}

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
      loki: LokiSettings | null;
    };

export function readIssuerConfig(environment: NodeJS.ProcessEnv): IssuerConfig {
  void environment;
  return null as never;
}
