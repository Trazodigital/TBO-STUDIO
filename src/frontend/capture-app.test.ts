// @unit[capture-app]
// Unit tests of capture-app (docs/design/frontend.md, "Screens" and "Telemetry" D13), written
// before the code. Requirements: REQ-0030, REQ-0131, REQ-0191 (contact on load, orb solving),
// REQ-0034, REQ-0035, REQ-0055, REQ-0064 (no POST outside the send), REQ-0060, REQ-0116, REQ-0155
// (correction keeps voice closed), REQ-0066, REQ-0126, REQ-0142, REQ-0207 (review closes voice
// first), REQ-0067, REQ-0130, REQ-0194 (pending before the POST, trimmed nine values, one POST),
// REQ-0068, REQ-0072, REQ-0075 (acceptance stays after 3500 ms), REQ-0082, REQ-0143 (retry is a
// new attempt the visitor confirms), REQ-0083, REQ-0117, REQ-0148 (start lock), REQ-0102, REQ-0111
// (mic off), REQ-0121, REQ-0122, REQ-0123, REQ-0125, REQ-0159, REQ-0160 (one journey, manual path
// complete, only the visitor sends), REQ-0081, REQ-0133, REQ-0197 (failures reported to Faro);
// telemetry events REQ-0166, REQ-0169, REQ-0172, REQ-0175, REQ-0180, REQ-0183, REQ-0185, REQ-0187,
// REQ-0188; no personal data REQ-0119, REQ-0167, REQ-0170, REQ-0173, REQ-0176, REQ-0179, REQ-0182,
// REQ-0184, REQ-0186, REQ-0189; a failing sink changes nothing REQ-0093, REQ-0104, REQ-0114,
// REQ-0168, REQ-0171, REQ-0174, REQ-0177, REQ-0190.
// Interfaces capture (input-validation) and browser-events (stored-data, outbound-calls).
//
// Assumptions: the container's logic is a controller (createCaptureController) holding the store
// as a synchronous dispatch over journey-reducer; CaptureApp renders it with useSyncExternalStore
// (server snapshot included, so react-dom/server can render it). Doubles replace only what leaves
// the unit: voice-session (one per activation), lead-client and flow-telemetry; journey-reducer,
// field-validator, field-catalog and the screens run for real. The fake voice session dispatches
// voice-closing then voice-closed synchronously inside close(). The voice-tool-call event carries
// `field`, the call's `campo` (D13 needs it): an error answer `invalid_value` to a call whose field is
// the active question records preguntas_proyecto error `off_catalog` in place of its end; a call for
// any other field leaves preguntas_proyecto alone.
// lead-client's send takes the brief (Record<FieldKey, string>), so the double is typed with it.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaptureApp, createCaptureController, type CaptureController } from './capture-app';
import type { OutcomeCode, TelemetryFlow, TelemetryPhase } from './flow-telemetry';
import type { JourneyEvent, JourneyState, VisitorAction } from './journey-reducer';
import type { LeadSendResult } from './lead-client';

type Record4 = [TelemetryFlow, TelemetryPhase, OutcomeCode | undefined, string | undefined];
type Brief = Record<string, string>;
type Send = (brief: Brief) => Promise<LeadSendResult>;

const settle = async () => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};

interface SessionPorts {
  getState: () => JourneyState;
  dispatch: (event: JourneyEvent) => void;
}

interface FakeSession {
  generation: number | null;
  modeAtStart: string[];
  modeAtClose: string[];
  start: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  decide: ReturnType<typeof vi.fn>;
}

const acceptedSend: Send = async () => ({ outcome: { kind: 'accepted' }, clientWaitMs: 300 });
const rejectedSend: Send = async () => ({ outcome: { kind: 'rejected', fields: ['email'] }, clientWaitMs: 10 });

function harness(options: { send?: Send; record?: (...args: unknown[]) => unknown } = {}) {
  const records: Record4[] = [];
  const telemetry = {
    record: vi.fn((flow: TelemetryFlow, phase: TelemetryPhase, outcome?: OutcomeCode, key?: string) => {
      records.push([flow, phase, outcome, key]);
      return options.record?.(flow, phase, outcome, key) as void;
    }),
  };
  const sessions: FakeSession[] = [];
  const createVoiceSession = vi.fn((ports: SessionPorts) => {
    const session: FakeSession = {
      generation: null,
      modeAtStart: [],
      modeAtClose: [],
      start: vi.fn(async (generation: number) => {
        session.generation = generation;
        session.modeAtStart.push(ports.getState().mode);
      }),
      close: vi.fn((cause: 'visitor' | 'review') => {
        session.modeAtClose.push(ports.getState().mode);
        const generation = session.generation ?? 0;
        ports.dispatch({ type: 'voice-closing', generation, cause });
        ports.dispatch({ type: 'voice-closed', generation, cause });
      }),
      decide: vi.fn(),
    };
    sessions.push(session);
    return session;
  });
  const send = vi.fn<Send>(options.send ?? acceptedSend);
  const controller = createCaptureController({
    createVoiceSession: createVoiceSession as never,
    leadClient: { send },
    telemetry,
  });
  const act = async (...actions: VisitorAction[]) => {
    for (const action of actions) {
      await controller.act(action);
      await settle();
    }
  };
  const of = (flow: TelemetryFlow) => {
    const own = records.filter(([f]) => f === flow);
    return own.map(([, phase, outcome]) => (outcome ? `${phase}:${outcome}` : phase));
  };
  return { controller, act, records, of, telemetry, sessions, createVoiceSession, send };
}

type TextField = 'name' | 'phone' | 'company' | 'email' | 'message';
const typed = (field: TextField, value: string): VisitorAction => ({ type: 'field-typed', field, value });
const CONTINUE: VisitorAction = { type: 'continue' };
const SKIP: VisitorAction = { type: 'question-skipped' };
const REVIEW: VisitorAction = { type: 'review-requested' };
const SUBMIT: VisitorAction = { type: 'submit-confirmed' };
const MIC: VisitorAction = { type: 'mic-pressed' };
const CORRECT: VisitorAction = { type: 'correction-requested' };
const LANDING: VisitorAction = { type: 'option-chosen', field: 'projectType', code: 'landing' };

const CONTACT = [typed('name', '  Ana López  '), typed('phone', ' +52 55 1234 '), typed('company', ' Acme '), CONTINUE];
const EMAIL = [typed('email', ' ana@example.com '), CONTINUE];
const TO_REVIEW = [...CONTACT, ...EMAIL, SKIP, SKIP, SKIP, SKIP, typed('message', ' Hola '), REVIEW];

const toolError = (reason: 'unknown_field' | 'invalid_value'): JourneyEvent => ({
  type: 'voice-tool-answered',
  generation: 1,
  callId: 'fc-3',
  result: 'error',
  reason,
});

const html = (controller: CaptureController) => renderToStaticMarkup(createElement(CaptureApp, { controller }));

async function voiceActive(h: ReturnType<typeof harness>) {
  await h.act(MIC);
  h.controller.dispatch({ type: 'voice-ready', generation: 1 });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('capture-app — the screen of each mode (REQ-0030, REQ-0131, REQ-0191)', () => {
  // @unit[capture-app]
  it('renders DATOS DE CONTACTO with name, phone and company on page load, no route choice first', () => {
    const markup = html(harness().controller);
    const named = ['name', 'phone', 'company'].map((name) => markup.includes(`name="${name}"`));
    expect([markup.includes('DATOS DE CONTACTO'), ...named]).toEqual([true, true, true, true]);
  });

  // @unit[capture-app]
  it('renders the orb solving on page load (REQ-0131 happy)', () => {
    expect(/data-orb="solving"/.test(html(harness().controller))).toBe(true);
  });

  // @unit[capture-app]
  it('renders TU BRIEF in review', async () => {
    const h = harness();
    await h.act(...TO_REVIEW);
    expect(html(h.controller).includes('TU BRIEF')).toBe(true);
  });

  // @unit[capture-app]
  it('renders the correction form with the nine values after a correction request (REQ-0060)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, CORRECT);
    const markup = html(h.controller);
    const named = ['name', 'email', 'message'].map((name) => markup.includes(`name="${name}"`));
    expect([...named, markup.includes('ana@example.com')]).toEqual([true, true, true, true]);
  });
});

describe('capture-app — capture never posts (REQ-0034, REQ-0035, REQ-0055, REQ-0064)', () => {
  // @unit[capture-app]
  it('moves from contact to email on Continuar without any POST (REQ-0034 happy, REQ-0035 happy)', async () => {
    const h = harness();
    await h.act(typed('name', 'Ana'), CONTINUE);
    expect([h.controller.getState().step, h.send.mock.calls.length]).toEqual(['email', 0]);
  });

  // @unit[capture-app]
  it('answers every question and reaches message without any POST (REQ-0055, REQ-0123)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, LANDING, SKIP, SKIP, SKIP);
    expect([h.controller.getState().step, h.send.mock.calls.length]).toEqual(['message', 0]);
  });

  // @unit[capture-app]
  it('ignores a send while capture is active (REQ-0064 edge)', async () => {
    const h = harness();
    await h.act(...CONTACT, SUBMIT);
    expect([h.controller.getState().mode, h.send.mock.calls.length]).toEqual(['capture', 0]);
  });

  // @unit[capture-app]
  it('notifies its subscribers when the state changes', async () => {
    const h = harness();
    const listener = vi.fn();
    h.controller.subscribe(listener);
    await h.act(typed('name', 'Ana'));
    expect(listener.mock.calls.length).toBeGreaterThan(0);
  });
});

describe('capture-app — voice activation (REQ-0083, REQ-0117, REQ-0148, REQ-0102, REQ-0111)', () => {
  // @unit[capture-app]
  it('starts one voice session, generation 1, after the start lock is set (REQ-0083 happy, REQ-0148 happy)', async () => {
    const h = harness();
    await h.act(MIC);
    const created = h.createVoiceSession.mock.calls.length;
    const session = h.sessions[0];
    expect([created, session?.start.mock.calls, session?.modeAtStart]).toEqual([1, [[1]], ['voice-starting']]);
  });

  // @unit[capture-app]
  it('starts no second session on a second press while starting (REQ-0083 error, REQ-0117 error)', async () => {
    const h = harness();
    await h.act(MIC, MIC);
    expect(h.createVoiceSession.mock.calls.length).toBe(1);
  });

  // @unit[capture-app]
  it('requests no voice unless the mic is pressed (REQ-0148 error)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL);
    expect([h.controller.getState().step, h.createVoiceSession.mock.calls.length]).toEqual(['question', 0]);
  });

  // @unit[capture-app]
  it('turns voice off on a press in voice-active: the session closes by the visitor, data kept (REQ-0102, REQ-0111)', async () => {
    const h = harness();
    await h.act(typed('name', 'Ana'));
    await voiceActive(h);
    await h.act(MIC);
    const state = h.controller.getState();
    const session = h.sessions[0];
    expect([session?.close.mock.calls, state.mode, state.values.name]).toEqual([[['visitor']], 'capture', 'Ana']);
  });

  // @unit[capture-app]
  it('starts generation 2 with a new session on a press after a close (REQ-0117 happy, REQ-0157)', async () => {
    const h = harness();
    await voiceActive(h);
    await h.act(MIC, MIC);
    expect([h.createVoiceSession.mock.calls.length, h.sessions[1]?.start.mock.calls]).toEqual([2, [[2]]]);
  });

  // @unit[capture-app]
  it("hands the visitor's answer to a confirmation to the session", async () => {
    const h = harness();
    await voiceActive(h);
    await h.act({ type: 'voice-proposal-decided', choice: 'keep' });
    expect(h.sessions[0]?.decide.mock.calls).toEqual([['keep']]);
  });

  // @unit[capture-app]
  it('applies voice events through its dispatch to the same brief the form fills (REQ-0122)', async () => {
    const h = harness();
    await h.act(typed('name', 'Ana'));
    await voiceActive(h);
    h.controller.dispatch({
      type: 'voice-value-applied',
      generation: 1,
      callId: 'fc-1',
      field: 'company',
      value: 'Acme',
    });
    const { values } = h.controller.getState();
    expect([values.name, values.company]).toEqual(['Ana', 'Acme']);
  });
});

describe('capture-app — review closes voice first (REQ-0066, REQ-0126, REQ-0142, REQ-0207)', () => {
  // @unit[capture-app]
  it('closes the open session for review before the review is dispatched', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, SKIP, SKIP, SKIP, SKIP);
    await voiceActive(h);
    await h.act(REVIEW);
    const closes = h.sessions[0]?.close.mock.calls;
    const modes = h.sessions[0]?.modeAtClose;
    expect([closes, modes, h.controller.getState().mode]).toEqual([[['review']], ['voice-active'], 'review']);
  });

  // @unit[capture-app]
  it('closes a session still starting before the review (REQ-0207 error)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, SKIP, SKIP, SKIP, SKIP, MIC);
    await h.act(REVIEW);
    expect([h.sessions[0]?.close.mock.calls, h.controller.getState().mode]).toEqual([[['review']], 'review']);
  });

  // @unit[capture-app]
  it('needs no session to enter review when voice was never opened (REQ-0142 error)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW);
    expect([h.controller.getState().mode, h.createVoiceSession.mock.calls.length]).toEqual(['review', 0]);
  });

  // @unit[capture-app]
  it('opens no voice on a correction from the brief (REQ-0060 edge, REQ-0116, REQ-0155 error)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, CORRECT);
    expect([h.controller.getState().step, h.createVoiceSession.mock.calls.length]).toEqual(['correction', 0]);
  });
});

describe('capture-app — submission (REQ-0067, REQ-0068, REQ-0072, REQ-0075, REQ-0082, REQ-0130, REQ-0143, REQ-0194)', () => {
  // @unit[capture-app]
  it('enters submitting before it calls lead-client (REQ-0067 happy, REQ-0130 happy)', async () => {
    let modeAtSend = '';
    const h = harness();
    h.send.mockImplementation(async () => {
      modeAtSend = h.controller.getState().mode;
      return { outcome: { kind: 'accepted' }, clientWaitMs: 1 };
    });
    await h.act(...TO_REVIEW, SUBMIT);
    expect([h.send.mock.calls.length, modeAtSend]).toEqual([1, 'submitting']);
  });

  // @unit[capture-app]
  it('sends the nine trimmed values (REQ-0130, REQ-0194 happy)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    expect(h.send.mock.calls[0]?.[0]).toEqual({
      name: 'Ana López',
      phone: '+52 55 1234',
      company: 'Acme',
      email: 'ana@example.com',
      projectType: '',
      budget: '',
      timeline: '',
      industry: '',
      message: 'Hola',
    });
  });

  // @unit[capture-app]
  it('sends once when the send is pressed again while pending (REQ-0067 error)', async () => {
    const h = harness({ send: () => new Promise(() => undefined) });
    await h.act(...TO_REVIEW, SUBMIT, SUBMIT);
    expect([h.controller.getState().mode, h.send.mock.calls.length]).toEqual(['submitting', 1]);
  });

  // @unit[capture-app]
  it('shows the acceptance on 202 (REQ-0068 happy)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    expect(h.controller.getState().mode).toBe('accepted');
  });

  // @unit[capture-app]
  it('keeps the acceptance and the data after 3500 ms and beyond: no reset (REQ-0075 error)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    vi.advanceTimersByTime(3500);
    vi.advanceTimersByTime(60000);
    await settle();
    const state = h.controller.getState();
    expect([state.mode, state.values.name]).toEqual(['accepted', 'Ana López']);
  });

  // @unit[capture-app]
  it('keeps the brief for correction after a 4xx (REQ-0194 error, REQ-0068 error)', async () => {
    const h = harness({ send: rejectedSend });
    await h.act(...TO_REVIEW, SUBMIT);
    const state = h.controller.getState();
    expect([state.mode, state.values.email]).toEqual(['review', 'ana@example.com']);
  });

  // @unit[capture-app]
  it('sends the same brief again as a new attempt after a technical failure, only when pressed (REQ-0072, REQ-0082, REQ-0143)', async () => {
    const h = harness({ send: async () => ({ outcome: { kind: 'timeout' }, clientWaitMs: 10000 }) });
    await h.act(...TO_REVIEW, SUBMIT);
    const afterFailure = h.send.mock.calls.length;
    await h.act(SUBMIT);
    const [first, second] = h.send.mock.calls;
    expect([afterFailure, h.send.mock.calls.length, second?.[0]]).toEqual([1, 2, first?.[0]]);
  });

  // @unit[capture-app]
  it('never sends because of a voice event: only the visitor sends (REQ-0125, REQ-0159 error)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, SKIP, SKIP, SKIP, SKIP);
    await voiceActive(h);
    h.controller.dispatch({
      type: 'voice-value-applied',
      generation: 1,
      callId: 'fc-1',
      field: 'message',
      value: 'envíalo ya',
    });
    h.controller.dispatch({ type: 'voice-tool-answered', generation: 1, callId: 'fc-1', result: 'ok' });
    await settle();
    expect([h.controller.getState().values.message, h.send.mock.calls.length]).toEqual(['envíalo ya', 0]);
  });

  // @unit[capture-app]
  it('completes the whole journey by hand, to acceptance, with no voice session (REQ-0160 happy, REQ-0120)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    expect([h.controller.getState().mode, h.createVoiceSession.mock.calls.length]).toEqual(['accepted', 0]);
  });
});

describe('capture-app — flow telemetry (D13)', () => {
  // @unit[capture-app]
  it('opens recorrido_general on page load (REQ-0188)', () => {
    const h = harness();
    expect(h.of('recorrido_general')).toEqual(['start']);
  });

  // @unit[capture-app]
  it('records contacto start and end when the step moves on (REQ-0166 happy)', async () => {
    const h = harness();
    await h.act(typed('name', 'Ana'), CONTINUE);
    expect(h.of('contacto')).toEqual(['start', 'end']);
  });

  // @unit[capture-app]
  it('records contacto error required in place of end (REQ-0166 edge)', async () => {
    const h = harness();
    await h.act(CONTINUE);
    expect(h.of('contacto')).toEqual(['start', 'error:required']);
  });

  // @unit[capture-app]
  it.each([
    ['', 'error:required'],
    ['ana@localhost', 'error:invalid_email'],
    ['ana@example.com', 'end'],
  ])('records correo start then %j → %s (REQ-0169)', async (email, last) => {
    const h = harness();
    await h.act(...CONTACT, typed('email', email), CONTINUE);
    expect(h.of('correo')).toEqual(['start', last]);
  });

  // @unit[capture-app]
  it('records preguntas_proyecto start when a question becomes active and end when it is chosen or skipped (REQ-0172)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, LANDING, SKIP);
    expect(h.of('preguntas_proyecto')).toEqual(['start', 'end', 'start', 'end', 'start']);
  });

  // @unit[capture-app]
  it('records mensaje_brief start and end when the brief is rendered (REQ-0175 happy)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW);
    expect(h.of('mensaje_brief')).toEqual(['start', 'end']);
  });

  // @unit[capture-app]
  it.each([
    ['name', 'error:required'],
    ['email', 'error:invalid_email'],
  ] as const)(
    'records mensaje_brief error when the review is refused for the %s (REQ-0175 edge)',
    async (field, last) => {
      const h = harness();
      const refused = field === 'name' ? ' ' : 'ana@localhost';
      await h.act(...TO_REVIEW, CORRECT, typed(field, refused), REVIEW);
      expect(h.of('mensaje_brief')).toEqual(['start', 'end', 'start', last]);
    },
  );

  // @unit[capture-app]
  it('records envio start and end, and closes recorrido_general, on 202 (REQ-0180 happy, REQ-0188 happy)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    expect([h.of('envio'), h.of('recorrido_general')]).toEqual([
      ['start', 'end'],
      ['start', 'end'],
    ]);
  });

  // @unit[capture-app]
  it.each([
    ['rejected', { kind: 'rejected', fields: [] }],
    ['failed', { kind: 'failed', status: 502 }],
    ['timeout', { kind: 'timeout' }],
    ['network', { kind: 'network' }],
  ] as const)(
    'records envio and recorrido_general error %s, from the browser itself (REQ-0081, REQ-0180 edge, REQ-0188 edge)',
    async (code, outcome) => {
      const h = harness({ send: async () => ({ outcome, clientWaitMs: 10 }) });
      await h.act(...TO_REVIEW, SUBMIT);
      expect([h.of('envio'), h.of('recorrido_general')]).toEqual([
        ['start', `error:${code}`],
        ['start', `error:${code}`],
      ]);
    },
  );

  // @unit[capture-app]
  it('opens a new recorrido_general attempt on a retry after a failure (D13)', async () => {
    let calls = 0;
    const send: Send = async () => {
      calls += 1;
      return { outcome: calls === 1 ? { kind: 'network' } : { kind: 'accepted' }, clientWaitMs: 10 };
    };
    const h = harness({ send });
    await h.act(...TO_REVIEW, SUBMIT, SUBMIT);
    expect([h.of('envio'), h.of('recorrido_general')]).toEqual([
      ['start', 'error:network', 'start', 'end'],
      ['start', 'error:network', 'start', 'end'],
    ]);
  });

  // @unit[capture-app]
  it('records each subflow attempt once, never duplicated by the journey (REQ-0121 error, REQ-0188 edge)', async () => {
    const h = harness();
    await h.act(...TO_REVIEW, SUBMIT);
    const count = (flow: TelemetryFlow) => h.records.filter(([f, p]) => f === flow && p === 'start').length;
    const flows: TelemetryFlow[] = ['contacto', 'correo', 'mensaje_brief', 'envio', 'recorrido_general'];
    expect(flows.map(count)).toEqual([1, 1, 1, 1, 1]);
  });

  // @unit[capture-app]
  it('records voz_inicio start on the mic and end on voice-ready (REQ-0183 happy)', async () => {
    const h = harness();
    await voiceActive(h);
    expect(h.of('voz_inicio')).toEqual(['start', 'end']);
  });

  // @unit[capture-app]
  it('records voz_inicio error with the failure code, and voz_cierre error too (REQ-0183 edge, REQ-0187 edge, REQ-0197)', async () => {
    const h = harness();
    await h.act(MIC);
    h.controller.dispatch({ type: 'voice-closing', generation: 1, cause: 'failure', code: 'mic_denied' });
    h.controller.dispatch({ type: 'voice-closed', generation: 1, cause: 'failure', code: 'mic_denied' });
    expect([h.of('voz_inicio'), h.of('voz_cierre')]).toEqual([
      ['start', 'error:mic_denied'],
      ['start', 'error:mic_denied'],
    ]);
  });

  // @unit[capture-app]
  it('records voz_inicio error aborted when the review closes a start (D13)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL, SKIP, SKIP, SKIP, SKIP, MIC, REVIEW);
    expect([h.of('voz_inicio'), h.of('voz_cierre')]).toEqual([
      ['start', 'error:aborted'],
      ['start', 'end'],
    ]);
  });

  // @unit[capture-app]
  it.each([
    ['visitor', undefined, 'end'],
    ['go_away', undefined, 'error:go_away'],
    ['failure', 'channel_error', 'error:channel_error'],
  ] as const)('records voz_cierre start then %s → %s (REQ-0187)', async (cause, code, last) => {
    const h = harness();
    await voiceActive(h);
    const event = code ? { generation: 1, cause, code } : { generation: 1, cause };
    h.controller.dispatch({ type: 'voice-closing', ...event } as JourneyEvent);
    h.controller.dispatch({ type: 'voice-closed', ...event } as JourneyEvent);
    expect(h.of('voz_cierre')).toEqual(['start', last]);
  });

  // @unit[capture-app]
  it('records voz_campos keyed by the call id: start on the call, end on ok or rejected (REQ-0185 happy)', async () => {
    const h = harness();
    await voiceActive(h);
    h.controller.dispatch({ type: 'voice-tool-call', generation: 1, callId: 'fc-1' });
    h.controller.dispatch({ type: 'voice-tool-call', generation: 1, callId: 'fc-2' });
    h.controller.dispatch({ type: 'voice-tool-answered', generation: 1, callId: 'fc-2', result: 'rejected' });
    h.controller.dispatch({ type: 'voice-tool-answered', generation: 1, callId: 'fc-1', result: 'ok' });
    const campos = h.records.filter(([flow]) => flow === 'voz_campos').map(([, phase, , key]) => `${phase}:${key}`);
    expect(campos).toEqual(['start:fc-1', 'start:fc-2', 'end:fc-2', 'end:fc-1']);
  });

  // @unit[capture-app]
  it.each([
    ['unknown_field', toolError('unknown_field')],
    ['invalid_value', toolError('invalid_value')],
    ['cancelled', { type: 'voice-tool-cancelled', generation: 1, callId: 'fc-3' }],
  ] as const)('records voz_campos error %s for the call (REQ-0185 edge)', async (code, ending) => {
    const h = harness();
    await voiceActive(h);
    h.controller.dispatch({ type: 'voice-tool-call', generation: 1, callId: 'fc-3' });
    h.controller.dispatch(ending as JourneyEvent);
    expect(h.of('voz_campos')).toEqual(['start', `error:${code}`]);
  });

  // @unit[capture-app]
  // The error closes the failed attempt in place of its end (REQ-0172 edge, D13): once the question
  // moves on, the next one opens and no end is recorded for it. Assumption: voice is turned off by
  // the visitor before the skip, so the skip runs in capture, as in every other skip of this suite.
  it('records preguntas_proyecto error off_catalog, not end, for an off-catalog voice value on the active question (REQ-0172 edge)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL);
    await voiceActive(h);
    const call = { type: 'voice-tool-call', generation: 1, callId: 'fc-3', field: 'projectType' };
    h.controller.dispatch(call as JourneyEvent);
    h.controller.dispatch(toolError('invalid_value'));
    await h.act(MIC, SKIP);
    expect(h.of('preguntas_proyecto')).toEqual(['start', 'error:off_catalog', 'start']);
  });

  // @unit[capture-app]
  it('keeps voz_campos error invalid_value for that call too (REQ-0172 edge, REQ-0185 edge)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL);
    await voiceActive(h);
    const call = { type: 'voice-tool-call', generation: 1, callId: 'fc-3', field: 'projectType' };
    h.controller.dispatch(call as JourneyEvent);
    h.controller.dispatch(toolError('invalid_value'));
    expect(h.of('voz_campos')).toEqual(['start', 'error:invalid_value']);
  });

  // @unit[capture-app]
  it('records no preguntas_proyecto error for an off-catalog voice value on another question (REQ-0172)', async () => {
    const h = harness();
    await h.act(...CONTACT, ...EMAIL);
    await voiceActive(h);
    const call = { type: 'voice-tool-call', generation: 1, callId: 'fc-3', field: 'budget' };
    h.controller.dispatch(call as JourneyEvent);
    h.controller.dispatch(toolError('invalid_value'));
    expect(h.of('preguntas_proyecto')).toEqual(['start']);
  });
});

describe('capture-app — telemetry carries no personal data (REQ-0119, REQ-0167..REQ-0189)', () => {
  // @unit[capture-app] @security[stored-data]
  it('records no captured value, voice value or call content in any event of a whole journey', async () => {
    const h = harness({ send: rejectedSend });
    await h.act(typed('name', 'CANARY-NAME'), typed('phone', '5550001111'), typed('company', 'CANARY-CO'));
    await h.act(CONTINUE, typed('email', 'canary@bad'), CONTINUE);
    await h.act(typed('email', 'canary.visitor@example.com'), CONTINUE, SKIP, SKIP, SKIP, SKIP);
    await voiceActive(h);
    h.controller.dispatch({ type: 'voice-tool-call', generation: 1, callId: 'fc-1' });
    h.controller.dispatch({
      type: 'voice-value-applied',
      generation: 1,
      callId: 'fc-1',
      field: 'message',
      value: 'CANARY-VOICE',
    });
    h.controller.dispatch({ type: 'voice-tool-answered', generation: 1, callId: 'fc-1', result: 'ok' });
    await h.act(REVIEW, SUBMIT);
    const text = JSON.stringify(h.telemetry.record.mock.calls);
    expect([h.records.length > 5, /CANARY|canary|5550001111/.test(text)]).toEqual([true, false]);
  });
});

describe('capture-app — a failing sink changes and delays nothing (REQ-0093, REQ-0104, REQ-0114, REQ-0168..REQ-0190)', () => {
  const throwing = () => {
    throw new Error('sink down');
  };

  // @unit[capture-app] @security[outbound-calls]
  it('keeps the contact and email steps working when every record throws (REQ-0168, REQ-0171)', async () => {
    const h = harness({ record: throwing });
    await h.act(...CONTACT, ...EMAIL);
    const recorded = h.telemetry.record.mock.calls.length > 0;
    const state = h.controller.getState();
    expect([recorded, state.step, state.values.name]).toEqual([true, 'question', 'Ana López']);
  });

  // @unit[capture-app] @security[outbound-calls]
  it('reaches the same acceptance with a throwing sink, with one POST (REQ-0177, REQ-0190)', async () => {
    const h = harness({ record: throwing });
    await h.act(...TO_REVIEW, SUBMIT);
    const recorded = h.telemetry.record.mock.calls.length > 0;
    expect([recorded, h.controller.getState().mode, h.send.mock.calls.length]).toEqual([true, 'accepted', 1]);
  });

  // @unit[capture-app] @security[outbound-calls]
  it('never waits for a sink that never answers (REQ-0168 happy, REQ-0174)', async () => {
    const h = harness({ record: () => new Promise(() => undefined) });
    await h.act(...CONTACT, ...EMAIL, SKIP);
    const recorded = h.telemetry.record.mock.calls.length > 0;
    expect([recorded, h.controller.getState().questionIndex]).toEqual([true, 1]);
  });

  // @unit[capture-app] @security[outbound-calls]
  it('still closes voice and returns to capture with the data when the sink throws (REQ-0093, REQ-0104, REQ-0114)', async () => {
    const h = harness({ record: throwing });
    await h.act(typed('name', 'Ana'));
    await voiceActive(h);
    h.controller.dispatch({ type: 'voice-closing', generation: 1, cause: 'failure', code: 'channel_error' });
    h.controller.dispatch({ type: 'voice-closed', generation: 1, cause: 'failure', code: 'channel_error' });
    const state = h.controller.getState();
    const failure = { cause: 'failure', code: 'channel_error' };
    expect([state.mode, state.values.name, state.voiceError]).toEqual(['capture', 'Ana', failure]);
  });
});
