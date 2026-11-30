// @unit[flow-telemetry]
// Stub of flow-telemetry (docs/design/frontend.md): the unit's signature and default values, nothing else.

export type TelemetryFlow =
  | 'contacto'
  | 'correo'
  | 'preguntas_proyecto'
  | 'mensaje_brief'
  | 'envio'
  | 'voz_inicio'
  | 'voz_campos'
  | 'voz_cierre'
  | 'recorrido_general';

export type TelemetryPhase = 'start' | 'end' | 'error';

export type OutcomeCode =
  | 'required'
  | 'invalid_email'
  | 'off_catalog'
  | 'unknown_field'
  | 'invalid_value'
  | 'rejected'
  | 'failed'
  | 'timeout'
  | 'network'
  | 'aborted'
  | 'cancelled'
  | 'mic_denied'
  | 'mic_unavailable'
  | 'voice_unavailable'
  | 'provider_busy'
  | 'provider_timeout'
  | 'provider_error'
  | 'internal_error'
  | 'rate_limited'
  | 'http_error'
  | 'connect_failed'
  | 'start_timeout'
  | 'go_away'
  | 'channel_error';

export interface TelemetryEvent {
  readonly event: string;
  readonly requirement: string;
  readonly correlation_id: string;
  readonly outcome?: OutcomeCode;
}

/** The item Faro hands to beforeSend (TransportItem of @grafana/faro-web-sdk 2.14.0). */
export interface FaroTransportItem {
  readonly type: string;
  readonly payload: { readonly name?: string; readonly attributes?: Record<string, string>; readonly [key: string]: unknown };
  readonly meta: Record<string, unknown>;
}

export interface FaroConfig {
  readonly url: string;
  readonly app: { readonly name: string };
  readonly instrumentations: readonly unknown[];
  readonly sessionTracking: { readonly enabled: boolean };
  readonly beforeSend: (item: FaroTransportItem) => FaroTransportItem | null;
}

export interface FaroLike {
  readonly api: { pushEvent(name: string, attributes?: Record<string, string>): void };
}

export interface FlowTelemetryDeps {
  /** import.meta.env.VITE_FARO_URL, read by the composition root. */
  readonly faroUrl: string | undefined;
  /** initializeFaro of @grafana/faro-web-sdk. */
  readonly initializeFaro: (config: FaroConfig) => FaroLike;
  /** crypto.randomUUID in the browser. */
  readonly randomUUID: () => string;
}

export interface FlowTelemetry {
  record(flow: TelemetryFlow, phase: TelemetryPhase, outcome?: OutcomeCode, attemptKey?: string): void;
}

export const TBO_EVENT_NAMES: readonly string[] = [];

export function createFlowTelemetry(_deps: FlowTelemetryDeps): FlowTelemetry {
  return null as unknown as FlowTelemetry;
}
