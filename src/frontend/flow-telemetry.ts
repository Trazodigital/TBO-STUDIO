// @unit[flow-telemetry] @sdoc[REQ-0133] @sdoc[REQ-0179] @sdoc[REQ-0114] @sdoc[REQ-0188] @sdoc[REQ-0260] @sdoc[REQ-0266] @sdoc[REQ-0267]
// Turns a flow boundary into its allowlisted tbo event — start, end or error with the flow's
// requirement and the attempt's correlation id — and hands it to Faro without ever failing or
// waiting (docs/design/frontend.md, "Telemetry"; ADR-0017).

export type TelemetryFlow =
  | 'contacto'
  | 'correo'
  | 'preguntas_proyecto'
  | 'mensaje_brief'
  | 'envio'
  | 'voz_inicio'
  | 'voz_campos'
  | 'voz_cierre'
  | 'recorrido_general'
  | 'presentacion';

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
  | 'channel_error'
  | 'video_unavailable'
  | 'autoplay_blocked';

export interface TelemetryEvent {
  readonly event: string;
  readonly requirement: string;
  readonly correlation_id: string;
  readonly outcome?: OutcomeCode;
}

/** The item Faro hands to beforeSend (TransportItem of @grafana/faro-web-sdk 2.14.0). */
export interface FaroTransportItem {
  readonly type: string;
  readonly payload: {
    readonly name?: string;
    readonly attributes?: Record<string, string>;
    readonly [key: string]: unknown;
  };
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

const APP_NAME = 'tbo-capture';

/** The requirement fixed per flow. */
const REQUIREMENTS: Readonly<Record<TelemetryFlow, string>> = {
  contacto: 'REQ-0166',
  correo: 'REQ-0169',
  preguntas_proyecto: 'REQ-0172',
  mensaje_brief: 'REQ-0175',
  envio: 'REQ-0180',
  voz_inicio: 'REQ-0183',
  voz_campos: 'REQ-0185',
  voz_cierre: 'REQ-0187',
  recorrido_general: 'REQ-0188',
  presentacion: 'REQ-0260',
};

const PHASES: readonly TelemetryPhase[] = ['start', 'end', 'error'];

/** The closed set of outcome codes: never a value, a field content, audio or a credential (REQ-0167, REQ-0179). */
const OUTCOME_CODES: ReadonlySet<string> = new Set<OutcomeCode>([
  'required',
  'invalid_email',
  'off_catalog',
  'unknown_field',
  'invalid_value',
  'rejected',
  'failed',
  'timeout',
  'network',
  'aborted',
  'cancelled',
  'mic_denied',
  'mic_unavailable',
  'voice_unavailable',
  'provider_busy',
  'provider_timeout',
  'provider_error',
  'internal_error',
  'rate_limited',
  'http_error',
  'connect_failed',
  'start_timeout',
  'go_away',
  'channel_error',
  'video_unavailable',
  'autoplay_blocked',
]);

/** The 30 tbo.<flow>.<phase> names, the only events beforeSend lets through. */
export const TBO_EVENT_NAMES: readonly string[] = Object.freeze(
  (Object.keys(REQUIREMENTS) as TelemetryFlow[]).flatMap((flow) => PHASES.map((phase) => `tbo.${flow}.${phase}`)),
);

const EVENT_NAMES: ReadonlySet<string> = new Set(TBO_EVENT_NAMES);
const ATTRIBUTES: ReadonlySet<string> = new Set(['requirement', 'correlation_id', 'outcome']);

/**
 * ADR-0017: only an item of type event, named one of the 30, whose attributes are only the
 * allowlisted ones, passes — with its metadata stripped to the app name. Anything else is null.
 */
function beforeSend(item: FaroTransportItem): FaroTransportItem | null {
  if (item.type !== 'event' || !EVENT_NAMES.has(item.payload.name ?? '')) return null;
  const attributes = item.payload.attributes ?? {};
  for (const [key, value] of Object.entries(attributes)) {
    if (!ATTRIBUTES.has(key) || typeof value !== 'string') return null;
    if (key === 'outcome' && !OUTCOME_CODES.has(value)) return null;
  }
  return { ...item, meta: { app: { name: APP_NAME } } };
}

function isHttpsUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Faro initialized once; without a valid VITE_FARO_URL, or when it throws, events are dropped (REQ-0093, REQ-0168). */
function startFaro(deps: FlowTelemetryDeps): FaroLike | null {
  if (!isHttpsUrl(deps.faroUrl)) return null;
  try {
    return deps.initializeFaro({
      url: deps.faroUrl,
      app: { name: APP_NAME },
      instrumentations: [],
      sessionTracking: { enabled: false },
      beforeSend,
    });
  } catch {
    return null;
  }
}

export function createFlowTelemetry(deps: FlowTelemetryDeps): FlowTelemetry {
  const faro = startFaro(deps);
  /** The open attempt per flow and key: one per flow, one per call id for voz_campos (D6). */
  const open = new Map<string, string>();

  function push(name: string, attributes: Record<string, string>): void {
    if (faro === null) return;
    try {
      // Never awaited: a failing, throwing or silent collector changes and delays nothing (REQ-0114, REQ-0190).
      faro.api.pushEvent(name, attributes);
    } catch {
      // The sink's failure stays here.
    }
  }

  return {
    record(flow, phase, outcome, attemptKey) {
      const slot = `${flow}\u0000${attemptKey ?? ''}`;
      let correlationId = open.get(slot);
      if (phase === 'start') {
        correlationId = deps.randomUUID();
        open.set(slot, correlationId);
      } else {
        if (correlationId === undefined) return; // an end or error with no open attempt is dropped
        open.delete(slot);
      }
      const attributes: Record<string, string> = { requirement: REQUIREMENTS[flow], correlation_id: correlationId };
      // An outcome outside the closed set is left out; the event is still sent.
      if (phase === 'error' && outcome !== undefined && OUTCOME_CODES.has(outcome)) attributes.outcome = outcome;
      push(`tbo.${flow}.${phase}`, attributes);
    },
  };
}
