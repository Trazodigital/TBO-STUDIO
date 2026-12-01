// @unit[journey-reducer] @sdoc[REQ-0067] @sdoc[REQ-0077] @sdoc[REQ-0100] @sdoc[REQ-0115] @sdoc[REQ-0207]
// Computes the next journey state — mode, capture step, the nine values, field errors, manual
// edits, pending conflict and current attempt — from the current one and one event
// (docs/design/frontend.md, "Modes and state" and journey-reducer). The only code that changes the
// journey state: an event it does not accept gives back the same state, unchanged.
import type { FieldKey } from './field-catalog';
import { validateField } from './field-validator';
import type { LeadOutcome } from './lead-client';

export type JourneyMode = 'capture' | 'voice-starting' | 'voice-active' | 'review' | 'submitting' | 'accepted';

export type CaptureStep = 'contact' | 'email' | 'question' | 'message' | 'correction';

export type FieldError = 'required' | 'invalid_email' | 'off_catalog' | 'too_long';

export type VoiceCloseCause = 'visitor' | 'review' | 'failure' | 'go_away';

export type VoiceFailureCode =
  | 'mic_denied'
  | 'mic_unavailable'
  | 'voice_unavailable'
  | 'provider_busy'
  | 'provider_timeout'
  | 'provider_error'
  | 'internal_error'
  | 'rate_limited'
  | 'http_error'
  | 'network'
  | 'start_timeout'
  | 'connect_failed'
  | 'channel_error';

export interface PendingConflict {
  readonly generation: number;
  readonly callId: string;
  readonly field: FieldKey;
  readonly value: string;
}

export type VoiceError = { readonly cause: 'failure'; readonly code: VoiceFailureCode } | { readonly cause: 'go_away' };

export interface JourneyState {
  readonly mode: JourneyMode;
  readonly step: CaptureStep;
  /** Active project question, 0..3: projectType, budget, timeline, industry. */
  readonly questionIndex: number;
  readonly values: Readonly<Record<FieldKey, string>>;
  readonly errors: Readonly<Partial<Record<FieldKey, FieldError>>>;
  readonly manualEdits: readonly FieldKey[];
  readonly pendingConflict: PendingConflict | null;
  /** Generation of the last voice session, 0..2^53-1; it is current only while voice is starting or active. */
  readonly voiceGeneration: number;
  readonly voiceError: VoiceError | null;
  /** Number of the last submission attempt, 0..2^53-1. */
  readonly attempt: number;
  readonly pendingAttempt: number | null;
  readonly lastOutcome: LeadOutcome | null;
}

export type ToolResult = 'ok' | 'rejected' | 'error';

export type JourneyEvent =
  | { readonly type: 'field-typed'; readonly field: FieldKey; readonly value: string }
  | { readonly type: 'continue' }
  | { readonly type: 'option-chosen'; readonly field: FieldKey; readonly code: string }
  | { readonly type: 'question-skipped' }
  | { readonly type: 'review-requested' }
  | { readonly type: 'correction-requested' }
  | { readonly type: 'submit-confirmed' }
  | { readonly type: 'submission-resolved'; readonly attempt: number; readonly outcome: LeadOutcome }
  | { readonly type: 'mic-pressed' }
  | { readonly type: 'voice-ready'; readonly generation: number }
  | {
      readonly type: 'voice-tool-call';
      readonly generation: number;
      readonly callId: string;
      /** The call's `campo` as received, when a string: a field key for telemetry, never a value (D13). */
      readonly field?: string;
    }
  | {
      readonly type: 'voice-value-applied';
      readonly generation: number;
      readonly callId: string;
      readonly field: FieldKey;
      readonly value: string;
    }
  | {
      readonly type: 'voice-confirm-requested';
      readonly generation: number;
      readonly callId: string;
      readonly field: FieldKey;
      readonly value: string;
    }
  | {
      readonly type: 'voice-tool-answered';
      readonly generation: number;
      readonly callId: string;
      readonly result: ToolResult;
      readonly reason?: 'unknown_field' | 'invalid_value';
    }
  | { readonly type: 'voice-tool-cancelled'; readonly generation: number; readonly callId: string }
  | {
      readonly type: 'voice-closing';
      readonly generation: number;
      readonly cause: VoiceCloseCause;
      readonly code?: VoiceFailureCode;
    }
  | {
      readonly type: 'voice-closed';
      readonly generation: number;
      readonly cause: VoiceCloseCause;
      readonly code?: VoiceFailureCode;
    };

export type VisitorAction =
  | { readonly type: 'field-typed'; readonly field: FieldKey; readonly value: string }
  | { readonly type: 'continue' }
  | { readonly type: 'option-chosen'; readonly field: FieldKey; readonly code: string }
  | { readonly type: 'question-skipped' }
  | { readonly type: 'review-requested' }
  | { readonly type: 'correction-requested' }
  | { readonly type: 'submit-confirmed' }
  | { readonly type: 'mic-pressed' }
  | { readonly type: 'voice-proposal-decided'; readonly choice: 'accept' | 'keep' };

/** The project questions in the order the flow asks them (REQ-0053). */
export const QUESTION_FIELDS: readonly FieldKey[] = ['projectType', 'budget', 'timeline', 'industry'];

const ALL_FIELDS: readonly FieldKey[] = [
  'name',
  'phone',
  'company',
  'email',
  'projectType',
  'budget',
  'timeline',
  'industry',
  'message',
];

const CONTACT_FIELDS: readonly FieldKey[] = ['name', 'phone', 'company'];

/** The top of the generation and attempt ranges, 2^53 - 1: a new session or attempt beyond it is refused. */
const MAX_COUNT = Number.MAX_SAFE_INTEGER;

export function initialJourneyState(): JourneyState {
  return {
    mode: 'capture',
    step: 'contact',
    questionIndex: 0,
    values: {
      name: '',
      phone: '',
      company: '',
      email: '',
      projectType: '',
      budget: '',
      timeline: '',
      industry: '',
      message: '',
    },
    errors: {},
    manualEdits: [],
    pendingConflict: null,
    voiceGeneration: 0,
    voiceError: null,
    attempt: 0,
    pendingAttempt: null,
    lastOutcome: null,
  };
}

const isCapture = (state: JourneyState) =>
  state.mode === 'capture' || state.mode === 'voice-starting' || state.mode === 'voice-active';

/** A voice event counts only for the current generation while voice is starting or active (REQ-0100, REQ-0115). */
const isCurrentVoice = (state: JourneyState, generation: number) =>
  (state.mode === 'voice-starting' || state.mode === 'voice-active') && generation === state.voiceGeneration;

function withoutError(errors: JourneyState['errors'], field: FieldKey): JourneyState['errors'] {
  if (!(field in errors)) return errors;
  const next = { ...errors };
  delete next[field];
  return next;
}

const withManualEdit = (edits: readonly FieldKey[], field: FieldKey) =>
  edits.includes(field) ? edits : [...edits, field];

/**
 * Validates `keys` through field-validator: valid values are saved normalized, invalid ones keep
 * their raw value and get their error. `ok` is true only when every key is valid.
 */
function check(
  state: JourneyState,
  keys: readonly FieldKey[],
): { ok: boolean; values: JourneyState['values']; errors: JourneyState['errors'] } {
  const values = { ...state.values };
  let errors = state.errors;
  let ok = true;
  for (const key of keys) {
    const verdict = validateField(key, state.values[key]);
    if (verdict.valid) {
      values[key] = verdict.value;
      errors = withoutError(errors, key);
    } else {
      ok = false;
      errors = { ...errors, [key]: verdict.reason as FieldError };
    }
  }
  return { ok, values, errors };
}

/**
 * Moves past the active question to the next one still unanswered, or to the message.
 * D2 (assumed): a question already answered by voice before the flow reaches it is skipped over.
 */
function advanceQuestion(
  state: JourneyState,
  values: JourneyState['values'],
  from: number,
): Pick<JourneyState, 'step' | 'questionIndex'> {
  for (let index = from; index < QUESTION_FIELDS.length; index += 1) {
    if (values[QUESTION_FIELDS[index]] === '') return { step: 'question', questionIndex: index };
  }
  return { step: 'message', questionIndex: state.questionIndex };
}

const activeQuestion = (state: JourneyState): FieldKey | null =>
  state.step === 'question' ? (QUESTION_FIELDS[state.questionIndex] ?? null) : null;

function onContinue(state: JourneyState): JourneyState {
  if (state.step === 'contact') {
    // REQ-0031, REQ-0032, REQ-0034, REQ-0135: the three trimmed values; moves on only when all are valid.
    const { ok, values, errors } = check(state, CONTACT_FIELDS);
    return ok ? { ...state, values, errors, step: 'email' } : { ...state, values, errors };
  }
  if (state.step === 'email') {
    // REQ-0038, REQ-0039, REQ-0042, REQ-0136: exactly one branch — Requerido, Email inválido or the first question.
    const { ok, values, errors } = check(state, ['email']);
    return ok ? { ...state, values, errors, ...advanceQuestion(state, values, 0) } : { ...state, values, errors };
  }
  return state;
}

function onOptionChosen(state: JourneyState, field: FieldKey, code: string): JourneyState {
  const inCorrection = state.step === 'correction';
  if (!inCorrection && activeQuestion(state) !== field) return state;
  const verdict = validateField(field, code);
  if (!verdict.valid) return state; // REQ-0052: an off-catalog code changes nothing.
  const values = { ...state.values, [field]: verdict.value };
  const next = {
    ...state,
    values,
    errors: withoutError(state.errors, field),
    manualEdits: withManualEdit(state.manualEdits, field),
  };
  // D5 (assumed): in correction a catalog choice does not move any step.
  return inCorrection ? next : { ...next, ...advanceQuestion(state, values, state.questionIndex + 1) };
}

function onSkip(state: JourneyState): JourneyState {
  const field = activeQuestion(state);
  if (field === null) return state;
  const values = { ...state.values, [field]: '' };
  return {
    ...state,
    values,
    errors: withoutError(state.errors, field),
    manualEdits: withManualEdit(state.manualEdits, field),
    ...advanceQuestion(state, values, state.questionIndex + 1),
  };
}

function onReviewRequested(state: JourneyState): JourneyState {
  // REQ-0207: while voice is starting or active, capture-app closes it first; until then the event is refused.
  if (state.mode !== 'capture' || (state.step !== 'message' && state.step !== 'correction')) return state;
  // REQ-0058, REQ-0061, REQ-0063: every value trimmed through the validator; name and email checked again.
  const { ok, values, errors } = check(state, ALL_FIELDS);
  if (!ok) return { ...state, values, errors };
  return { ...state, values, errors: {}, mode: 'review', lastOutcome: null };
}

function onSubmitConfirmed(state: JourneyState): JourneyState {
  // REQ-0067, REQ-0082: only from review, one attempt at a time; REQ-0070: never right after a rejection.
  if (state.mode !== 'review' || state.pendingAttempt !== null || state.lastOutcome?.kind === 'rejected') return state;
  if (state.attempt >= MAX_COUNT) return state;
  const attempt = state.attempt + 1;
  return { ...state, mode: 'submitting', attempt, pendingAttempt: attempt, lastOutcome: null };
}

function onSubmissionResolved(state: JourneyState, attempt: number, outcome: LeadOutcome): JourneyState {
  // REQ-0077: the answer of any attempt but the current one is dropped.
  if (state.mode !== 'submitting' || attempt !== state.pendingAttempt) return state;
  // REQ-0068, REQ-0075: 202 is the only acceptance, and it is terminal.
  const mode = outcome.kind === 'accepted' ? 'accepted' : 'review';
  return { ...state, mode, pendingAttempt: null, lastOutcome: outcome };
}

function onVoiceValueApplied(state: JourneyState, callId: string, field: FieldKey, value: string): JourneyState {
  const verdict = validateField(field, value);
  if (!verdict.valid) return state;
  const values = { ...state.values, [field]: verdict.value };
  // D3 (assumed): an accepted replacement ends the manual mark of its field.
  const accepted = state.pendingConflict?.callId === callId;
  const next: JourneyState = {
    ...state,
    values,
    errors: withoutError(state.errors, field),
    manualEdits: accepted ? state.manualEdits.filter((key) => key !== field) : state.manualEdits,
    pendingConflict: accepted ? null : state.pendingConflict,
  };
  // REQ-0108: on the active question a voice value moves on as a selection does; REQ-0036, REQ-0105:
  // contact and email steps never move.
  return activeQuestion(state) === field
    ? { ...next, ...advanceQuestion(state, values, state.questionIndex + 1) }
    : next;
}

const endConflict = (state: JourneyState, callId: string): JourneyState =>
  state.pendingConflict?.callId === callId ? { ...state, pendingConflict: null } : state;

function onVoiceClosed(state: JourneyState, cause: VoiceCloseCause, code: VoiceFailureCode | undefined): JourneyState {
  // REQ-0092, REQ-0107, REQ-0110: a pending conflict is cancelled, the manual value kept;
  // REQ-0112, REQ-0151: a failure or a GoAway leaves a recoverable error.
  const voiceError: VoiceError | null =
    cause === 'failure'
      ? { cause: 'failure', code: code ?? 'channel_error' }
      : cause === 'go_away'
        ? { cause: 'go_away' }
        : null;
  return { ...state, mode: 'capture', pendingConflict: null, voiceError };
}

function reduceVoice(state: JourneyState, event: Extract<JourneyEvent, { generation: number }>): JourneyState {
  if (!isCurrentVoice(state, event.generation)) return state;
  switch (event.type) {
    case 'voice-ready':
      return state.mode === 'voice-starting' ? { ...state, mode: 'voice-active' } : state;
    case 'voice-value-applied':
      return onVoiceValueApplied(state, event.callId, event.field, event.value);
    case 'voice-confirm-requested':
      // D6 (assumed): one confirmation at a time; a new one replaces the older.
      return {
        ...state,
        pendingConflict: { generation: event.generation, callId: event.callId, field: event.field, value: event.value },
      };
    case 'voice-tool-answered':
    case 'voice-tool-cancelled':
      return endConflict(state, event.callId);
    case 'voice-closed':
      return onVoiceClosed(state, event.cause, event.code);
    default:
      // voice-tool-call and voice-closing change no state: they are recorded by capture-app.
      return state;
  }
}

export function journeyReducer(state: JourneyState, event: JourneyEvent): JourneyState {
  switch (event.type) {
    case 'field-typed':
      // REQ-0033, REQ-0040, REQ-0062, REQ-0206: the value, its error cleared, a manual edit (D3); no step moves.
      if (!isCapture(state)) return state;
      return {
        ...state,
        values: { ...state.values, [event.field]: event.value },
        errors: withoutError(state.errors, event.field),
        manualEdits: withManualEdit(state.manualEdits, event.field),
      };
    case 'continue':
      return isCapture(state) ? onContinue(state) : state;
    case 'option-chosen':
      return isCapture(state) ? onOptionChosen(state, event.field, event.code) : state;
    case 'question-skipped':
      return isCapture(state) ? onSkip(state) : state;
    case 'review-requested':
      return onReviewRequested(state);
    case 'correction-requested':
      // REQ-0060, REQ-0140: back to every field at once; voice stays closed (REQ-0116).
      return state.mode === 'review' ? { ...state, mode: 'capture', step: 'correction' } : state;
    case 'submit-confirmed':
      return onSubmitConfirmed(state);
    case 'submission-resolved':
      return onSubmissionResolved(state, event.attempt, event.outcome);
    case 'mic-pressed':
      // REQ-0083, REQ-0148: the mode voice-starting is the start lock; a new generation per activation.
      if (state.mode !== 'capture' || state.voiceGeneration >= MAX_COUNT) return state;
      return { ...state, mode: 'voice-starting', voiceGeneration: state.voiceGeneration + 1, voiceError: null };
    default:
      return reduceVoice(state, event);
  }
}
