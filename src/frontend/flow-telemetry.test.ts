// @unit[flow-telemetry]
// Unit tests of flow-telemetry (docs/design/frontend.md, "Telemetry"), written before the code.
// Requirements: the 30 tbo events (27 until change request #44 added the presentation's three) and their
// fields — REQ-0166, REQ-0169, REQ-0172, REQ-0175,
// REQ-0180, REQ-0183, REQ-0185, REQ-0187, REQ-0188, REQ-0260 (presentacion), REQ-0266, REQ-0267; no personal
// data in any event — REQ-0167,
// REQ-0170, REQ-0173, REQ-0176, REQ-0179, REQ-0182, REQ-0184, REQ-0186, REQ-0189; a failing sink
// changes and delays nothing — REQ-0093, REQ-0104, REQ-0114, REQ-0168, REQ-0171, REQ-0174, REQ-0177,
// REQ-0190; REQ-0133, REQ-0197 (the browser reports to Faro). ADR-0017, D6, D14.
// Interface browser-events leaves the product: templates outbound-calls and stored-data.
//
// Assumptions: Faro's initializeFaro, the collector behind it and crypto.randomUUID are doubles
// (no network); VITE_FARO_URL reaches the unit as `faroUrl`, read by the composition root; an
// outcome outside the closed set of codes is left out of the event, which is still sent. D14 (that
// the real 2.14.0 SDK sends no automatic signal with this configuration) is left to integration.
import { describe, expect, it, vi } from 'vitest';
import {
  createFlowTelemetry,
  TBO_EVENT_NAMES,
  type FaroConfig,
  type FaroTransportItem,
  type TelemetryFlow,
} from './flow-telemetry';

const URL_OK = 'https://faro-collector-prod-us-central-0.grafana.net/collect/example-app-key-not-real';

const FLOWS: [TelemetryFlow, string][] = [
  ['contacto', 'REQ-0166'],
  ['correo', 'REQ-0169'],
  ['preguntas_proyecto', 'REQ-0172'],
  ['mensaje_brief', 'REQ-0175'],
  ['envio', 'REQ-0180'],
  ['voz_inicio', 'REQ-0183'],
  ['voz_campos', 'REQ-0185'],
  ['voz_cierre', 'REQ-0187'],
  ['recorrido_general', 'REQ-0188'],
  ['presentacion', 'REQ-0260'],
];

type PushEvent = (name: string, attributes?: Record<string, string>) => unknown;
type FaroPush = (name: string, attributes?: Record<string, string>) => void;

interface HarnessOptions {
  faroUrl?: string | undefined;
  pushEvent?: PushEvent;
  initThrows?: boolean;
}

/** An event as Faro received it: its name and its attributes, flattened. */
interface PushedEvent {
  name: string;
  requirement?: string;
  correlation_id?: string;
  outcome?: string;
}

function harness(options: HarnessOptions = {}) {
  let counter = 0;
  const configs: FaroConfig[] = [];
  const pushEvent = vi.fn(options.pushEvent ?? (() => undefined));
  const initializeFaro = vi.fn((config: FaroConfig) => {
    configs.push(config);
    if (options.initThrows) throw new Error('faro init failed');
    return { api: { pushEvent: pushEvent as unknown as FaroPush } };
  });
  const randomUUID = vi.fn(() => `00000000-0000-4000-8000-00000000000${++counter}`);
  const faroUrl = 'faroUrl' in options ? options.faroUrl : URL_OK;
  const telemetry = createFlowTelemetry({ faroUrl, initializeFaro, randomUUID });
  return { telemetry, initializeFaro, pushEvent, randomUUID, configs };
}

function pushed(pushEvent: ReturnType<typeof vi.fn>): PushedEvent[] {
  return pushEvent.mock.calls.map(([name, attributes]) => ({ name: String(name), ...(attributes as object) }));
}

function eventItem(overrides: Partial<FaroTransportItem> = {}): FaroTransportItem {
  return {
    type: 'event',
    payload: {
      name: 'tbo.contacto.start',
      attributes: { requirement: 'REQ-0166', correlation_id: 'id-1' },
      domain: 'tbo',
      timestamp: '2026-11-29T12:00:00.000Z',
    },
    meta: {
      app: { name: 'tbo-capture', version: '1.0.0' },
      session: { id: 'session-CANARY' },
      user: { email: 'canary.visitor@example.com' },
      page: { url: 'https://tbo.example.test/?email=canary.visitor@example.com' },
      browser: { userAgent: 'CANARY-UA' },
    },
    ...overrides,
  };
}

describe('flow-telemetry — the 30 event names (event names 30..30)', () => {
  // @unit[flow-telemetry]
  it('allowlists exactly 30 names, tbo.<flow>.<phase> for the ten flows and three phases', () => {
    const expected = FLOWS.flatMap(([flow]) => ['start', 'end', 'error'].map((phase) => `tbo.${flow}.${phase}`));
    expect([TBO_EVENT_NAMES.length, [...TBO_EVENT_NAMES].sort()]).toEqual([30, expected.sort()]);
  });

  // @unit[flow-telemetry]
  it('holds no duplicate name, so no 31st or 29th distinct name (just outside)', () => {
    expect(new Set(TBO_EVENT_NAMES).size).toBe(30);
  });
});

describe('flow-telemetry — Faro initialization (VITE_FARO_URL, optional)', () => {
  // @unit[flow-telemetry] @security[outbound-calls]
  it('initializes Faro once with the url, the app name tbo-capture and no instrumentation', () => {
    const { initializeFaro, configs } = harness();
    const config = configs[0];
    const seen = [initializeFaro.mock.calls.length, config?.url, config?.app, config?.instrumentations];
    expect(seen).toEqual([1, URL_OK, { name: 'tbo-capture' }, []]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it('turns session tracking off and installs a beforeSend hook', () => {
    const { configs } = harness();
    expect([configs[0]?.sessionTracking?.enabled, typeof configs[0]?.beforeSend]).toEqual([false, 'function']);
  });

  // @unit[flow-telemetry] @security[outbound-calls]
  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['not https', 'http://faro.example.test/collect/x'],
    ['not a URL', 'faro collector'],
  ])('never initializes Faro when the url is %s, and drops the events without failing', (_label, faroUrl) => {
    const { telemetry, initializeFaro } = harness({ faroUrl });
    const result = telemetry.record('contacto', 'start') as unknown;
    expect([result, initializeFaro.mock.calls.length]).toEqual([undefined, 0]);
  });

  // @unit[flow-telemetry] @security[outbound-calls]
  it('keeps working, dropping events, when initializeFaro throws (REQ-0093, REQ-0168)', () => {
    const { telemetry, initializeFaro } = harness({ initThrows: true });
    expect([initializeFaro.mock.calls.length, telemetry.record('contacto', 'start')]).toEqual([1, undefined]);
  });
});

describe('flow-telemetry — events and their fields (REQ-0166..REQ-0188)', () => {
  // @unit[flow-telemetry]
  it.each(FLOWS)(
    'sends tbo.%s.start then .end with requirement %s and the attempt correlation_id',
    (flow, requirement) => {
      const { telemetry, pushEvent } = harness();
      telemetry.record(flow, 'start');
      telemetry.record(flow, 'end');
      const id = '00000000-0000-4000-8000-000000000001';
      expect(pushed(pushEvent)).toEqual([
        { name: `tbo.${flow}.start`, requirement, correlation_id: id },
        { name: `tbo.${flow}.end`, requirement, correlation_id: id },
      ]);
    },
  );

  // @unit[flow-telemetry]
  it.each(FLOWS)(
    'sends tbo.%s.error in place of .end, with requirement %s, the same id and the outcome',
    (flow, requirement) => {
      const { telemetry, pushEvent } = harness();
      telemetry.record(flow, 'start');
      telemetry.record(flow, 'error', 'failed');
      const id = '00000000-0000-4000-8000-000000000001';
      expect(pushed(pushEvent)[1]).toEqual({
        name: `tbo.${flow}.error`,
        requirement,
        correlation_id: id,
        outcome: 'failed',
      });
    },
  );

  // @unit[flow-telemetry]
  it('opens each attempt with a new crypto.randomUUID', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('envio', 'start');
    telemetry.record('envio', 'error', 'timeout');
    telemetry.record('envio', 'start');
    telemetry.record('envio', 'end');
    const ids = pushed(pushEvent).map((event) => event.correlation_id);
    expect(ids).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000002',
    ]);
  });

  // @unit[flow-telemetry]
  it.each(['end', 'error'] as const)('drops an %s with no open attempt', (phase) => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('correo', phase, phase === 'error' ? 'required' : undefined);
    telemetry.record('correo', 'start');
    expect(pushed(pushEvent).map((event) => event.name)).toEqual(['tbo.correo.start']);
  });

  // @unit[flow-telemetry]
  it('closes an attempt once: a second end after it is dropped', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('contacto', 'start');
    telemetry.record('contacto', 'end');
    telemetry.record('contacto', 'end');
    expect(pushed(pushEvent).map((event) => event.name)).toEqual(['tbo.contacto.start', 'tbo.contacto.end']);
  });

  /** D6: two llenar_campo calls open at once, each paired by its call id. */
  // @unit[flow-telemetry]
  it('pairs each voz_campos start with its own end or error, keyed by the call id', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('voz_campos', 'start', undefined, 'call-A');
    telemetry.record('voz_campos', 'start', undefined, 'call-B');
    telemetry.record('voz_campos', 'error', 'cancelled', 'call-A');
    telemetry.record('voz_campos', 'end', undefined, 'call-B');
    const events = pushed(pushEvent);
    expect(events.map((event) => [event.name, event.correlation_id])).toEqual([
      ['tbo.voz_campos.start', '00000000-0000-4000-8000-000000000001'],
      ['tbo.voz_campos.start', '00000000-0000-4000-8000-000000000002'],
      ['tbo.voz_campos.error', '00000000-0000-4000-8000-000000000001'],
      ['tbo.voz_campos.end', '00000000-0000-4000-8000-000000000002'],
    ]);
  });

  // @unit[flow-telemetry]
  it('keeps the attempts of different flows apart', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('recorrido_general', 'start');
    telemetry.record('contacto', 'start');
    telemetry.record('contacto', 'end');
    telemetry.record('recorrido_general', 'end');
    const ids = pushed(pushEvent).map((event) => event.correlation_id);
    expect([ids[0] === ids[3], ids[1] === ids[0]]).toEqual([true, false]);
  });

  // @unit[flow-telemetry]
  it('sends only the attributes requirement, correlation_id and outcome', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('envio', 'start');
    telemetry.record('envio', 'error', 'network');
    const attributes = (pushEvent.mock.calls[1]?.[1] ?? {}) as object;
    expect(Object.keys(attributes).sort()).toEqual(['correlation_id', 'outcome', 'requirement']);
  });
});

describe('flow-telemetry — no personal data (REQ-0167, REQ-0179, REQ-0182, REQ-0184, REQ-0189)', () => {
  // @unit[flow-telemetry] @security[stored-data]
  it('leaves a value that is not an outcome code out of the event, which is still sent', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('correo', 'start');
    telemetry.record('correo', 'error', 'canary.visitor@example.com' as never);
    const names = pushed(pushEvent).map((event) => event.name);
    const text = JSON.stringify(pushEvent.mock.calls);
    expect([names, text.includes('canary')]).toEqual([['tbo.correo.start', 'tbo.correo.error'], false]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it('never sends the attempt key: a voz_campos call id stays out of the event', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('voz_campos', 'start', undefined, 'CANARY-CALL-ID');
    telemetry.record('voz_campos', 'end', undefined, 'CANARY-CALL-ID');
    const text = JSON.stringify(pushEvent.mock.calls);
    expect([pushEvent.mock.calls.length, text.includes('CANARY')]).toEqual([2, false]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it.each([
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
  ] as const)('sends the closed outcome code %s as it is', (outcome) => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('voz_inicio', 'start');
    telemetry.record('voz_inicio', 'error', outcome);
    expect(pushed(pushEvent)[1]?.outcome).toBe(outcome);
  });
});

describe('flow-telemetry — beforeSend allowlist (ADR-0017)', () => {
  type BeforeSend = (item: FaroTransportItem) => FaroTransportItem | null;
  const beforeSend = () => harness().configs[0]?.beforeSend as BeforeSend;

  // @unit[flow-telemetry] @security[stored-data]
  it('passes an allowlisted tbo event and keeps its name and attributes', () => {
    const result = beforeSend()(eventItem());
    const attributes = { requirement: 'REQ-0166', correlation_id: 'id-1' };
    expect([result?.payload.name, result?.payload.attributes]).toEqual(['tbo.contacto.start', attributes]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it('strips the metadata to the app name: no session, user, page or browser', () => {
    const result = beforeSend()(eventItem());
    const text = JSON.stringify(result);
    const meta = { app: { name: 'tbo-capture' } };
    expect([result?.meta, text.includes('CANARY'), text.includes('canary')]).toEqual([meta, false, false]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it.each(['exception', 'log', 'measurement', 'trace'])('drops an item of type %s', (type) => {
    const hook = beforeSend();
    expect([typeof hook, hook(eventItem({ type }))]).toEqual(['function', null]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it.each(['tbo.contacto.foo', 'click', 'faro.performance.web-vitals', 'tbo.pago.start', ''])(
    'drops an event named %j, not one of the 30',
    (name) => {
      const hook = beforeSend();
      const attributes = { requirement: 'REQ-0166', correlation_id: 'id-1' };
      const item = eventItem({ payload: { name, attributes } });
      expect([typeof hook, hook(item)]).toEqual(['function', null]);
    },
  );

  // @unit[flow-telemetry] @security[stored-data]
  it('drops an event carrying an attribute beyond requirement, correlation_id and outcome', () => {
    const hook = beforeSend();
    const item = eventItem({
      payload: {
        name: 'tbo.correo.error',
        attributes: {
          requirement: 'REQ-0169',
          correlation_id: 'id-1',
          outcome: 'invalid_email',
          email: 'canary.visitor@example.com',
        },
      },
    });
    expect([typeof hook, hook(item)]).toEqual(['function', null]);
  });
});

describe('flow-telemetry — a failing sink changes and delays nothing (REQ-0093, REQ-0104, REQ-0114, REQ-0168, REQ-0190)', () => {
  // @unit[flow-telemetry] @security[outbound-calls]
  it('swallows a pushEvent that throws: record returns normally', () => {
    const { telemetry, pushEvent } = harness({
      pushEvent: () => {
        throw new Error('collector down');
      },
    });
    expect([telemetry.record('contacto', 'start'), pushEvent.mock.calls.length]).toEqual([undefined, 1]);
  });

  // @unit[flow-telemetry] @security[outbound-calls]
  it('never waits for a collector that never answers: record returns synchronously, not a promise', () => {
    const { telemetry, pushEvent } = harness({ pushEvent: () => new Promise(() => undefined) });
    const result = telemetry.record('envio', 'start') as unknown;
    expect([result, pushEvent.mock.calls.length]).toEqual([undefined, 1]);
  });

  // @unit[flow-telemetry] @security[outbound-calls]
  it('keeps pairing attempts after a throwing push: the end still carries the start id', () => {
    let calls = 0;
    const { telemetry, pushEvent } = harness({
      pushEvent: () => {
        calls += 1;
        if (calls === 1) throw new Error('collector down');
      },
    });
    telemetry.record('mensaje_brief', 'start');
    telemetry.record('mensaje_brief', 'end');
    expect(pushed(pushEvent).map((event) => event.correlation_id)).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000001',
    ]);
  });
});

describe('flow-telemetry — the presentation flow (REQ-0260, REQ-0266, REQ-0267, D13, ADR-0020)', () => {
  type BeforeSend = (item: FaroTransportItem) => FaroTransportItem | null;

  // @unit[flow-telemetry]
  it('sends tbo.presentacion.start with requirement REQ-0260 and no outcome, then .end with the same id', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('presentacion', 'start');
    telemetry.record('presentacion', 'end');
    const id = '00000000-0000-4000-8000-000000000001';
    expect(pushed(pushEvent)).toEqual([
      { name: 'tbo.presentacion.start', requirement: 'REQ-0260', correlation_id: id },
      { name: 'tbo.presentacion.end', requirement: 'REQ-0260', correlation_id: id },
    ]);
  });

  // @unit[flow-telemetry]
  it.each(['video_unavailable', 'autoplay_blocked'] as const)(
    'sends tbo.presentacion.error with the outcome %s in place of the end (ADR-0020 happy)',
    (outcome) => {
      const { telemetry, pushEvent } = harness();
      telemetry.record('presentacion', 'start');
      telemetry.record('presentacion', 'error', outcome);
      expect(pushed(pushEvent)[1]).toEqual({
        name: 'tbo.presentacion.error',
        requirement: 'REQ-0260',
        correlation_id: '00000000-0000-4000-8000-000000000001',
        outcome,
      });
    },
  );

  // @unit[flow-telemetry]
  it('drops a second outcome of the same page load: one start and one end or error, 2 events at most', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('presentacion', 'start');
    telemetry.record('presentacion', 'error', 'autoplay_blocked');
    telemetry.record('presentacion', 'end');
    telemetry.record('presentacion', 'error', 'video_unavailable');
    expect(pushed(pushEvent).map((event) => event.name)).toEqual(['tbo.presentacion.start', 'tbo.presentacion.error']);
  });

  // @unit[flow-telemetry]
  it.each(['end', 'error'] as const)('drops a presentacion %s with no open attempt', (phase) => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('presentacion', phase, phase === 'error' ? 'video_unavailable' : undefined);
    telemetry.record('presentacion', 'start');
    expect(pushed(pushEvent).map((event) => event.name)).toEqual(['tbo.presentacion.start']);
  });

  // @unit[flow-telemetry]
  it('keeps the presentation attempt apart from the journey: the ids of the two flows differ (REQ-0188)', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('presentacion', 'start');
    telemetry.record('recorrido_general', 'start');
    telemetry.record('presentacion', 'end');
    telemetry.record('recorrido_general', 'end');
    const ids = pushed(pushEvent).map((event) => event.correlation_id);
    expect([ids[0] === ids[2], ids[1] === ids[3], ids[0] === ids[1]]).toEqual([true, true, false]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it('sends only requirement, correlation_id and outcome, and a value that is not a code stays out (REQ-0266)', () => {
    const { telemetry, pushEvent } = harness();
    telemetry.record('presentacion', 'start');
    telemetry.record('presentacion', 'error', 'canary.visitor@example.com' as never);
    const attributes = (pushEvent.mock.calls[1]?.[1] ?? {}) as object;
    const text = JSON.stringify(pushEvent.mock.calls);
    const keys = Object.keys(attributes).sort();
    expect([keys, text.includes('canary')]).toEqual([['correlation_id', 'requirement'], false]);
  });

  // @unit[flow-telemetry] @security[stored-data]
  it.each(['tbo.presentacion.start', 'tbo.presentacion.end', 'tbo.presentacion.error'])(
    'lets beforeSend pass %s with its attributes and only the app name as metadata',
    (name) => {
      const hook = harness().configs[0]?.beforeSend as BeforeSend;
      const attributes = { requirement: 'REQ-0260', correlation_id: 'id-1' };
      const result = hook(eventItem({ payload: { name, attributes } }));
      expect([result?.payload.name, result?.payload.attributes, result?.meta]).toEqual([
        name,
        attributes,
        { app: { name: 'tbo-capture' } },
      ]);
    },
  );

  // @unit[flow-telemetry] @security[stored-data]
  it('still drops a presentacion event with a fourth attribute or a phase that does not exist', () => {
    const hook = harness().configs[0]?.beforeSend as BeforeSend;
    const wide = eventItem({
      payload: {
        name: 'tbo.presentacion.error',
        attributes: { requirement: 'REQ-0260', correlation_id: 'id-1', outcome: 'video_unavailable', url: '/x' },
      },
    });
    const phase = eventItem({
      payload: { name: 'tbo.presentacion.click', attributes: { requirement: 'REQ-0260', correlation_id: 'id-1' } },
    });
    expect([typeof hook, hook(wide), hook(phase)]).toEqual(['function', null, null]);
  });

  // @unit[flow-telemetry] @security[outbound-calls]
  it('never waits for the collector and swallows its failure for the presentation too (REQ-0267)', () => {
    const throwing = harness({
      pushEvent: () => {
        throw new Error('collector down');
      },
    });
    const silent = harness({ pushEvent: () => new Promise(() => undefined) });
    const results = [
      throwing.telemetry.record('presentacion', 'start') as unknown,
      silent.telemetry.record('presentacion', 'start') as unknown,
    ];
    expect([results, throwing.pushEvent.mock.calls.length, silent.pushEvent.mock.calls.length]).toEqual([
      [undefined, undefined],
      1,
      1,
    ]);
  });
});
