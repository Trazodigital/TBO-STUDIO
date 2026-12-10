// @unit[capture-app] @sdoc[REQ-0207] @sdoc[REQ-0130] @sdoc[REQ-0081] @sdoc[REQ-0188] @sdoc[REQ-0121] @sdoc[REQ-0125] @sdoc[REQ-0172]
// @sdoc[REQ-0227] @sdoc[REQ-0230] @sdoc[REQ-0232] @sdoc[REQ-0246] @sdoc[REQ-0247]
// Composes the journey — holds the store, renders the screen of the current mode, turns visitor
// actions and voice events into journey events and starts voice sessions and submission attempts
// (docs/design/frontend.md, capture-app). Every event goes through dispatch, so it is the one place
// that records flow boundaries in flow-telemetry (D13).
import { useSyncExternalStore, type ReactElement } from 'react';
import { BriefReview } from './brief-review';
import { CaptureForm } from './capture-form';
import { CorrectionForm } from './correction-form';
import { fields, type FieldKey } from './field-catalog';
import type { FlowTelemetry, OutcomeCode, TelemetryFlow, TelemetryPhase } from './flow-telemetry';
import {
  initialJourneyState,
  journeyReducer,
  QUESTION_FIELDS,
  type JourneyEvent,
  type JourneyState,
  type VisitorAction,
} from './journey-reducer';
import type { LeadClient, LeadOutcome } from './lead-client';
import { VoiceControl } from './voice-control';
import type { VoiceSession } from './voice-session';

export interface CaptureAppDeps {
  /** One voice-session per activation, wired by the composition root with audio-io and live-channel. */
  readonly createVoiceSession: (ports: {
    getState: () => JourneyState;
    dispatch: (event: JourneyEvent) => void;
  }) => VoiceSession;
  readonly leadClient: LeadClient;
  readonly telemetry: FlowTelemetry;
}

/** The store and the container's logic: every event goes through dispatch. */
export interface CaptureController {
  getState(): JourneyState;
  subscribe(listener: () => void): () => void;
  dispatch(event: JourneyEvent): void;
  act(action: VisitorAction): Promise<void>;
  /**
   * The inquiry's part of "interacting with the inquiry" (REQ-0227): true while voice starts or runs (a pending
   * confirmation exists only there) and while a send is pending. The only thing the page reads from the inquiry.
   */
  isBusy(): boolean;
}

type RecordFn = (flow: TelemetryFlow, phase: TelemetryPhase, outcome?: OutcomeCode, attemptKey?: string) => void;

const isVoiceOpen = (state: JourneyState) => state.mode === 'voice-starting' || state.mode === 'voice-active';
const isCapture = (state: JourneyState) => state.mode === 'capture' || isVoiceOpen(state);
const isCurrentVoice = (state: JourneyState, generation: number) =>
  isVoiceOpen(state) && generation === state.voiceGeneration;

/** The first error among `keys`, as an outcome code; a code outside the closed set is left out (too_long). */
function errorCode(state: JourneyState, keys: readonly FieldKey[]): OutcomeCode | undefined {
  for (const key of keys) {
    const error = state.errors[key];
    if (error === 'too_long') return undefined;
    if (error !== undefined) return error;
  }
  return undefined;
}

const activeQuestion = (state: JourneyState) =>
  isCapture(state) && state.step === 'question' ? state.questionIndex : null;

/** D13: the flow boundaries one event crosses, read from the state before and after it. */
function recordBoundaries(prev: JourneyState, next: JourneyState, event: JourneyEvent, record: RecordFn): void {
  switch (event.type) {
    case 'continue':
      if (!isCapture(prev)) return;
      if (prev.step === 'contact') {
        record('contacto', 'start');
        if (next.step !== 'contact') record('contacto', 'end');
        else record('contacto', 'error', errorCode(next, ['name', 'phone', 'company']));
      } else if (prev.step === 'email') {
        record('correo', 'start');
        if (next.step !== 'email') record('correo', 'end');
        else record('correo', 'error', errorCode(next, ['email']));
      }
      break;
    case 'review-requested':
      if (prev.mode !== 'capture' || (prev.step !== 'message' && prev.step !== 'correction')) return;
      record('mensaje_brief', 'start');
      if (next.mode === 'review') record('mensaje_brief', 'end');
      else record('mensaje_brief', 'error', errorCode(next, ['name', 'email']));
      break;
    case 'submit-confirmed':
      if (next.mode === 'submitting' && prev.mode === 'review') record('envio', 'start');
      break;
    case 'submission-resolved':
      if (prev.mode !== 'submitting' || event.attempt !== prev.pendingAttempt) return;
      if (event.outcome.kind === 'accepted') record('envio', 'end');
      else record('envio', 'error', event.outcome.kind); // REQ-0081: reported from the browser itself
      break;
    case 'mic-pressed':
      if (next.mode === 'voice-starting' && prev.mode === 'capture') record('voz_inicio', 'start');
      break;
    case 'voice-ready':
      if (prev.mode === 'voice-starting' && next.mode === 'voice-active') record('voz_inicio', 'end');
      break;
    case 'voice-tool-call':
      if (isCurrentVoice(prev, event.generation)) record('voz_campos', 'start', undefined, event.callId);
      break;
    case 'voice-tool-answered':
      if (!isCurrentVoice(prev, event.generation)) return;
      if (event.result === 'error') record('voz_campos', 'error', event.reason, event.callId);
      else record('voz_campos', 'end', undefined, event.callId);
      break;
    case 'voice-tool-cancelled':
      if (isCurrentVoice(prev, event.generation)) record('voz_campos', 'error', 'cancelled', event.callId);
      break;
    case 'voice-closing':
      if (isCurrentVoice(prev, event.generation)) record('voz_cierre', 'start');
      break;
    case 'voice-closed': {
      if (!isCurrentVoice(prev, event.generation)) return;
      const code: OutcomeCode | undefined =
        event.cause === 'failure' ? (event.code ?? 'channel_error') : event.cause === 'go_away' ? 'go_away' : undefined;
      if (prev.mode === 'voice-starting') record('voz_inicio', 'error', code ?? 'aborted');
      if (code === undefined) record('voz_cierre', 'end');
      else record('voz_cierre', 'error', code);
      break;
    }
    default:
      break;
  }
}

/** The field key of the question active in `state`, if any. */
function activeQuestionField(state: JourneyState): FieldKey | null {
  const index = activeQuestion(state);
  return index === null ? null : (QUESTION_FIELDS[index] ?? null);
}

/** The nine values of the brief, in the catalog's order: already trimmed by the review (REQ-0194). */
const briefOf = (state: JourneyState): Readonly<Record<FieldKey, string>> =>
  Object.fromEntries(fields.map((definition) => [definition.key, state.values[definition.key]])) as Record<
    FieldKey,
    string
  >;

// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the controller with CaptureApp
export function createCaptureController(deps: CaptureAppDeps): CaptureController {
  let state = initialJourneyState();
  const listeners = new Set<() => void>();
  let session: VoiceSession | null = null;
  /** recorrido_general: open from page load, or from a retry after a failure, until the delivery outcome. */
  let journeyOpen = false;

  /** A failing, throwing or silent sink changes and delays nothing (REQ-0093, REQ-0114, REQ-0190). */
  const record: RecordFn = (flow, phase, outcome, attemptKey) => {
    try {
      void deps.telemetry.record(flow, phase, outcome, attemptKey);
    } catch {
      // Telemetry never changes the journey.
    }
  };

  function recordJourney(prev: JourneyState, next: JourneyState, event: JourneyEvent): void {
    if (event.type === 'submit-confirmed' && next.mode === 'submitting' && prev.mode === 'review' && !journeyOpen) {
      record('recorrido_general', 'start');
      journeyOpen = true;
    }
    if (
      event.type === 'submission-resolved' &&
      prev.mode === 'submitting' &&
      event.attempt === prev.pendingAttempt &&
      journeyOpen
    ) {
      record(
        'recorrido_general',
        event.outcome.kind === 'accepted' ? 'end' : 'error',
        event.outcome.kind === 'accepted' ? undefined : event.outcome.kind,
      );
      journeyOpen = false;
    }
  }

  /** D13: the field of each open llenar_campo call, by call id, as voice-session reported it. */
  const callFields = new Map<string, string>();
  /** preguntas_proyecto: the active question's attempt already ended in error, so no end follows. */
  let questionFailed = false;

  /**
   * preguntas_proyecto (D13, REQ-0172): a question that becomes active starts; one that stops being
   * active was chosen or skipped and ends — unless a voice value off its catalog already ended it in
   * error `off_catalog`. The voice-proposal-resolver answers such a value `invalid_value`.
   */
  function recordQuestion(prev: JourneyState, next: JourneyState, event: JourneyEvent): void {
    if (event.type === 'voice-tool-call' && event.field !== undefined) callFields.set(event.callId, event.field);
    if (event.type === 'voice-tool-answered' || event.type === 'voice-tool-cancelled') {
      const field = callFields.get(event.callId);
      callFields.delete(event.callId);
      const offCatalog =
        event.type === 'voice-tool-answered' && event.result === 'error' && event.reason === 'invalid_value';
      const onActive = field !== undefined && field === activeQuestionField(prev);
      if (offCatalog && onActive && isCurrentVoice(prev, event.generation) && !questionFailed) {
        record('preguntas_proyecto', 'error', 'off_catalog');
        questionFailed = true;
      }
    }
    if (event.type === 'voice-closed') callFields.clear(); // its calls are answered or cancelled by now
    const before = activeQuestion(prev);
    const after = activeQuestion(next);
    if (before === after) return;
    if (before !== null && !questionFailed) record('preguntas_proyecto', 'end');
    questionFailed = false;
    if (after !== null) record('preguntas_proyecto', 'start');
  }

  function dispatch(event: JourneyEvent): void {
    const prev = state;
    const next = journeyReducer(prev, event);
    state = next;
    recordJourney(prev, next, event);
    recordBoundaries(prev, next, event, record);
    recordQuestion(prev, next, event);
    if (next !== prev) listeners.forEach((listener) => listener());
  }

  /** REQ-0130, REQ-0194: one POST of the current attempt; only its outcome is dispatched (REQ-0077). */
  async function submit(attempt: number): Promise<void> {
    let outcome: LeadOutcome;
    try {
      outcome = (await deps.leadClient.send(briefOf(state))).outcome;
    } catch {
      outcome = { kind: 'network' };
    }
    dispatch({ type: 'submission-resolved', attempt, outcome });
  }

  function startVoice(): void {
    dispatch({ type: 'mic-pressed' });
    if (state.mode !== 'voice-starting') return;
    // REQ-0083, REQ-0117: one session per activation, started after the start lock is set.
    session = deps.createVoiceSession({ getState: () => state, dispatch });
    // A session that cannot start leaves the lock to its own failure event; the press itself never throws.
    Promise.resolve(session?.start(state.voiceGeneration)).catch(() => undefined);
  }

  record('recorrido_general', 'start'); // page load (D13)
  journeyOpen = true;

  return {
    getState: () => state,

    isBusy: () => isVoiceOpen(state) || state.mode === 'submitting',

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispatch,

    async act(action) {
      switch (action.type) {
        case 'mic-pressed':
          if (state.mode === 'capture') startVoice();
          else if (state.mode === 'voice-active') session?.close('visitor'); // voice off, data kept (REQ-0111)
          return; // voice-starting: the start lock ignores the press (REQ-0083)
        case 'voice-proposal-decided':
          session?.decide(action.choice);
          return;
        case 'review-requested':
          // REQ-0207, REQ-0142: voice is closed, and its resources released, before the review.
          if (isVoiceOpen(state)) session?.close('review');
          dispatch(action);
          return;
        case 'submit-confirmed': {
          const before = state.pendingAttempt;
          dispatch(action);
          const attempt = state.pendingAttempt;
          // Not awaited: the visitor is never blocked by the 10 s wait; a second press is ignored (REQ-0067).
          if (state.mode === 'submitting' && attempt !== null && attempt !== before) void submit(attempt);
          return;
        }
        default:
          dispatch(action);
      }
    },
  };
}

export interface CaptureAppProps {
  readonly controller: CaptureController;
  /** The page's reduced motion (REQ-0228): a view prop, never put in the store (REQ-0230). */
  readonly still?: boolean;
}

/** REQ-0232: translucent, blurred glass of radius 28 px, the same in every mode and under reduced motion. */
const GLASS = 'rounded-[28px] border border-white/10 bg-white/5 backdrop-blur-md';

/**
 * The inquiry section's content (change request #44): the heading, then the form card and the voice panel card.
 * landing-page owns the `<section id="captura">` around it. The contact step is in the store from the load, so
 * its fields are there at once, with no entrance animation (REQ-0030, REQ-0191, D30).
 */
export function CaptureApp({ controller, still = false }: CaptureAppProps): ReactElement | null {
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const onAction = (action: VisitorAction) => void controller.act(action);
  const inCapture = isCapture(state);
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <header className="space-y-3 text-center">
        <h2 className="text-3xl font-semibold">Captura inteligente</h2>
        <p className="mx-auto max-w-2xl opacity-80">
          Escribe tus datos en nuestra interfaz o deja que el asistente de voz complete los campos conversando contigo.
        </p>
      </header>
      {/* REQ-0246: side by side from 1024 px, the form at 72 % and the voice panel at 28 %; stacked below it. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[72fr_28fr]">
        <div data-card="form" className={`${GLASS} p-8`}>
          {inCapture && <h3 className="mb-6 text-xl font-semibold">Inicia una consulta</h3>}
          {inCapture && state.step === 'correction' && (
            <CorrectionForm state={state} fields={fields} onAction={onAction} />
          )}
          {inCapture && state.step !== 'correction' && (
            <CaptureForm state={state} fields={fields} onAction={onAction} />
          )}
          {!inCapture && <BriefReview state={state} fields={fields} onAction={onAction} />}
        </div>
        <div data-card="voice" className={`${GLASS} p-8`}>
          <VoiceControl state={state} still={still} onAction={onAction} />
        </div>
      </div>
    </div>
  );
}
