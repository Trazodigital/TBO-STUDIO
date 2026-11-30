// @unit[journey-reducer]
// Unit tests of journey-reducer (docs/design/frontend.md, "Modes and state" and the unit's rules),
// written before the code. Every rule on modes and fields is tested here as a pure function.
// Requirements: contact REQ-0030..0036, REQ-0131, REQ-0134, REQ-0135, REQ-0206; email REQ-0037..0045,
// REQ-0136, REQ-0137; questions REQ-0046, REQ-0048, REQ-0050..0053, REQ-0055, REQ-0138; message and
// brief REQ-0058, REQ-0060..0066, REQ-0140, REQ-0207; submission REQ-0064, REQ-0067, REQ-0068,
// REQ-0070, REQ-0072, REQ-0075, REQ-0077, REQ-0082, REQ-0143, REQ-0144, REQ-0194; voice REQ-0083,
// REQ-0084, REQ-0089, REQ-0091, REQ-0092, REQ-0098, REQ-0100..0102, REQ-0105, REQ-0107, REQ-0108,
// REQ-0110, REQ-0111, REQ-0115..0117, REQ-0122, REQ-0125, REQ-0152, REQ-0155, REQ-0159, REQ-0160.
// D2, D3, D5, D6. Interface capture crosses the trust boundary (input-validation).
//
// Assumptions (stated in the verification plan): the state and event shapes are the ones the
// stub declares; a closed voice generation is no longer current, so its late events are dropped;
// at the top of the generation or attempt range (2^53 - 1) a new session or attempt is refused.
// field-validator and field-catalog run for real (calls: [field-validator]).
import { describe, expect, it } from 'vitest';
import type { FieldKey } from './field-catalog';
import { initialJourneyState, journeyReducer, type JourneyEvent, type JourneyState } from './journey-reducer';

const MAX = Number.MAX_SAFE_INTEGER;

type Outcome = Extract<JourneyEvent, { type: 'submission-resolved' }>['outcome'];
type CloseCause = 'visitor' | 'review' | 'failure' | 'go_away';
type CloseCode = 'mic_denied' | 'channel_error' | 'connect_failed';

function reduce(events: JourneyEvent[], from: JourneyState = initialJourneyState()): JourneyState {
  return events.reduce(journeyReducer, from);
}

function type(field: FieldKey, value: string): JourneyEvent {
  return { type: 'field-typed', field, value };
}

const EMPTY = {
  name: '',
  phone: '',
  company: '',
  email: '',
  projectType: '',
  budget: '',
  timeline: '',
  industry: '',
  message: '',
};

const CONTINUE: JourneyEvent = { type: 'continue' };
const SKIP: JourneyEvent = { type: 'question-skipped' };
const REVIEW: JourneyEvent = { type: 'review-requested' };
const SUBMIT: JourneyEvent = { type: 'submit-confirmed' };
const CORRECT: JourneyEvent = { type: 'correction-requested' };
const MIC: JourneyEvent = { type: 'mic-pressed' };
const LANDING: JourneyEvent = { type: 'option-chosen', field: 'projectType', code: 'landing' };
const HEALTH: JourneyEvent = { type: 'option-chosen', field: 'industry', code: 'health' };

const TO_EMAIL: JourneyEvent[] = [type('name', 'Ana'), type('phone', '55 1234'), type('company', 'Acme'), CONTINUE];
const TO_QUESTIONS: JourneyEvent[] = [...TO_EMAIL, type('email', 'ana@example.com'), CONTINUE];
const TO_MESSAGE: JourneyEvent[] = [...TO_QUESTIONS, SKIP, SKIP, SKIP, SKIP];
const TO_REVIEW: JourneyEvent[] = [...TO_MESSAGE, type('message', 'Hola'), REVIEW];
const TO_SUBMITTING: JourneyEvent[] = [...TO_REVIEW, SUBMIT];

const VOICE_ON: JourneyEvent[] = [MIC, { type: 'voice-ready', generation: 1 }];

const applied = (field: FieldKey, value: string, generation = 1, callId = 'call-1'): JourneyEvent => ({
  type: 'voice-value-applied',
  generation,
  callId,
  field,
  value,
});
const confirmAsked = (field: FieldKey, value: string, generation = 1, callId = 'call-1'): JourneyEvent => ({
  type: 'voice-confirm-requested',
  generation,
  callId,
  field,
  value,
});
const answered = (result: 'ok' | 'rejected' | 'error', generation = 1, callId = 'call-1'): JourneyEvent => ({
  type: 'voice-tool-answered',
  generation,
  callId,
  result,
});
const resolved = (outcome: Outcome, attempt = 1): JourneyEvent => ({
  type: 'submission-resolved',
  attempt,
  outcome,
});

function closed(cause: CloseCause, generation = 1, code?: CloseCode): JourneyEvent {
  if (code === undefined) return { type: 'voice-closed', generation, cause };
  return { type: 'voice-closed', generation, cause, code };
}

describe('journey-reducer — page load (REQ-0030, REQ-0131, REQ-0191)', () => {
  // @unit[journey-reducer]
  it('starts in capture, step contact, with no voice session and no attempt', () => {
    const { mode, step, voiceGeneration, attempt, pendingAttempt } = initialJourneyState();
    expect([mode, step, voiceGeneration, attempt, pendingAttempt]).toEqual(['capture', 'contact', 0, 0, null]);
  });

  // @unit[journey-reducer]
  it('starts with the nine values empty and no error, conflict or result', () => {
    const { values, errors, pendingConflict, lastOutcome, voiceError } = initialJourneyState();
    expect([values, errors, pendingConflict, lastOutcome, voiceError]).toEqual([EMPTY, {}, null, null, null]);
  });
});

describe('journey-reducer — contact step', () => {
  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with an empty name sets Requerido and stays on contact (REQ-0031 happy, REQ-0135 error)', () => {
    const state = reduce([CONTINUE]);
    expect([state.step, state.errors.name]).toEqual(['contact', 'required']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with a name of only spaces keeps phone and company and stays on contact (REQ-0031 error)', () => {
    const state = reduce([type('name', '   '), type('phone', '5512'), type('company', 'Acme'), CONTINUE]);
    const { step, errors, values } = state;
    expect([step, errors.name, values.phone, values.company]).toEqual(['contact', 'required', '5512', 'Acme']);
  });

  // @unit[journey-reducer]
  it('Continuar saves name, phone and company trimmed and moves to email (REQ-0032 happy, REQ-0135 happy)', () => {
    const state = reduce([type('name', '  Ana  '), type('phone', ' 55 1234 '), type('company', ' Acme '), CONTINUE]);
    const { step, values } = state;
    expect([step, values.name, values.phone, values.company]).toEqual(['email', 'Ana', '55 1234', 'Acme']);
  });

  // @unit[journey-reducer]
  it('Continuar saves a phone and a company of only spaces as empty strings (REQ-0032 error)', () => {
    const state = reduce([type('name', 'Ana'), type('phone', '   '), type('company', '  '), CONTINUE]);
    expect([state.step, state.values.phone, state.values.company]).toEqual(['email', '', '']);
  });

  // @unit[journey-reducer]
  it('typing a name after Requerido clears the error and stays on contact until Continuar (REQ-0033 happy, REQ-0206 happy)', () => {
    const state = reduce([CONTINUE, type('name', 'Ana')]);
    expect([state.step, state.values.name, state.errors.name]).toEqual(['contact', 'Ana', undefined]);
  });

  // @unit[journey-reducer]
  it('allows moving on with phone and company empty (REQ-0034 happy)', () => {
    expect(reduce([type('name', 'Ana'), CONTINUE]).step).toBe('email');
  });

  /** Enter in a contact input is Continuar of that step only (capture-form): it never starts a submission. */
  // @unit[journey-reducer]
  it('Continuar on contact opens email and starts no submission (REQ-0035 happy)', () => {
    const state = reduce([type('name', 'Ana'), CONTINUE]);
    expect([state.step, state.mode, state.attempt, state.pendingAttempt]).toEqual(['email', 'capture', 0, null]);
  });

  // @unit[journey-reducer]
  it('a rejected name can be corrected: edit, then Continuar opens email (REQ-0134 happy)', () => {
    expect(reduce([CONTINUE, type('name', 'Ana'), CONTINUE]).step).toBe('email');
  });

  // @unit[journey-reducer]
  it('editing a rejected name without Continuar stays on contact (REQ-0134 error)', () => {
    const state = reduce([CONTINUE, type('name', 'Ana'), type('name', 'Ana María')]);
    expect([state.step, state.values.name]).toEqual(['contact', 'Ana María']);
  });

  // @unit[journey-reducer]
  it('a voice-applied name clears Requerido and stays on contact (REQ-0033 edge, REQ-0036 happy, REQ-0105)', () => {
    const state = reduce([CONTINUE, ...VOICE_ON, applied('name', 'Ana')]);
    expect([state.step, state.values.name, state.errors.name]).toEqual(['contact', 'Ana', undefined]);
  });

  // @unit[journey-reducer]
  it('a voice proposal awaiting confirmation does not clear Requerido nor change the name (REQ-0036 error, REQ-0206 edge)', () => {
    const state = reduce([type('name', ' '), CONTINUE, ...VOICE_ON, confirmAsked('name', 'Ana')]);
    const { errors, values, pendingConflict } = state;
    expect([errors.name, values.name === 'Ana', pendingConflict?.field]).toEqual(['required', false, 'name']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with a name above 120 code units stays on contact with too_long (ADR-0016)', () => {
    const state = reduce([type('name', 'n'.repeat(121)), CONTINUE]);
    expect([state.step, state.errors.name]).toEqual(['contact', 'too_long']);
  });
});

describe('journey-reducer — email step', () => {
  // @unit[journey-reducer]
  it('keeps name, phone and company when email is shown (REQ-0037 happy)', () => {
    const { step, values } = reduce(TO_EMAIL);
    expect([step, values.name, values.phone, values.company]).toEqual(['email', 'Ana', '55 1234', 'Acme']);
  });

  // @unit[journey-reducer]
  it('accepts persona@gmail.com and opens projectType (REQ-0037 edge)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'persona@gmail.com'), CONTINUE]);
    expect([state.step, state.questionIndex, state.values.email]).toEqual(['question', 0, 'persona@gmail.com']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with an empty email sets Requerido and stays on email (REQ-0038 happy)', () => {
    const state = reduce([...TO_EMAIL, CONTINUE]);
    expect([state.step, state.errors.email]).toEqual(['email', 'required']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with an email of only spaces sets Requerido, not Email inválido (REQ-0038 error)', () => {
    const state = reduce([...TO_EMAIL, type('email', '   '), CONTINUE]);
    expect([state.step, state.errors.email]).toEqual(['email', 'required']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('Continuar with usuario@localhost sets Email inválido and stays on email (REQ-0039)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'usuario@localhost'), CONTINUE]);
    expect([state.step, state.errors.email]).toEqual(['email', 'invalid_email']);
  });

  // @unit[journey-reducer]
  it('editing the email after an error clears it and keeps email active (REQ-0040 happy)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'bad'), CONTINUE, type('email', 'ana@')]);
    expect([state.step, state.errors.email, state.values.email]).toEqual(['email', undefined, 'ana@']);
  });

  // @unit[journey-reducer]
  it('a voice-applied email clears the error and does not confirm the step (REQ-0040 edge, REQ-0105)', () => {
    const state = reduce([...TO_EMAIL, CONTINUE, ...VOICE_ON, applied('email', 'ana@example.com')]);
    expect([state.step, state.errors.email, state.values.email]).toEqual(['email', undefined, 'ana@example.com']);
  });

  // @unit[journey-reducer]
  it('Continuar saves email.trim() with its case kept and keeps the contact (REQ-0041)', () => {
    const { values } = reduce([...TO_EMAIL, type('email', '  Ana.Lopez@Example.COM  '), CONTINUE]);
    const contact = [values.name, values.phone, values.company];
    expect([values.email, ...contact]).toEqual(['Ana.Lopez@Example.COM', 'Ana', '55 1234', 'Acme']);
  });

  // @unit[journey-reducer]
  it('a valid email resolves only the move to projectType, with no error (REQ-0042 happy, REQ-0136 happy)', () => {
    const state = reduce(TO_QUESTIONS);
    expect([state.step, state.questionIndex, state.errors]).toEqual(['question', 0, {}]);
  });

  // @unit[journey-reducer]
  it('an invalid non-empty email resolves only the error branch (REQ-0042 edge, REQ-0137 error)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'ana.example.com'), CONTINUE]);
    expect([state.step, state.errors.email]).toEqual(['email', 'invalid_email']);
  });

  // @unit[journey-reducer]
  it('a failed email keeps name, phone and company (REQ-0043 happy)', () => {
    const { errors, values } = reduce([...TO_EMAIL, type('email', 'bad'), CONTINUE]);
    const contact = [values.name, values.phone, values.company];
    expect([errors.email, ...contact]).toEqual(['invalid_email', 'Ana', '55 1234', 'Acme']);
  });

  // @unit[journey-reducer]
  it('only typing an email does not move on (REQ-0136 error)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'ana@example.com')]);
    expect([state.step, state.values.email]).toEqual(['email', 'ana@example.com']);
  });

  // @unit[journey-reducer]
  it('a voice replacement the visitor keeps out leaves the email and its error as they were (REQ-0045 happy)', () => {
    const asked = confirmAsked('email', 'otro@example.com');
    const state = reduce([...TO_EMAIL, type('email', 'bad'), CONTINUE, ...VOICE_ON, asked, answered('rejected')]);
    expect([state.values.email, state.errors.email, state.pendingConflict]).toEqual(['bad', 'invalid_email', null]);
  });

  // @unit[journey-reducer]
  it('a voice proposal arriving after the session closed is dropped (REQ-0045 edge)', () => {
    const before = reduce([...TO_EMAIL, type('email', 'ana@example.com'), ...VOICE_ON, closed('visitor')]);
    const after = journeyReducer(before, applied('email', 'otro@example.com'));
    expect([before.mode, after]).toEqual(['capture', before]);
  });
});

describe('journey-reducer — project questions (active question index 0..3)', () => {
  // @unit[journey-reducer]
  it('opens projectType, index 0 (the minimum), after the email is confirmed (REQ-0046 happy)', () => {
    const state = reduce(TO_QUESTIONS);
    expect([state.step, state.questionIndex]).toEqual(['question', 0]);
  });

  // @unit[journey-reducer]
  it('a selection stores the code and activates the next question at once, without Continuar (REQ-0048)', () => {
    const state = reduce([...TO_QUESTIONS, LANDING]);
    expect([state.values.projectType, state.step, state.questionIndex]).toEqual(['landing', 'question', 1]);
  });

  // @unit[journey-reducer]
  it('a voice-applied option on the active question advances like a selection (REQ-0048 happy, REQ-0108 happy)', () => {
    const state = reduce([...TO_QUESTIONS, ...VOICE_ON, applied('projectType', 'webapp')]);
    expect([state.values.projectType, state.questionIndex]).toEqual(['webapp', 1]);
  });

  // @unit[journey-reducer]
  it('a voice proposal of the active question awaiting confirmation does not advance (REQ-0108 error)', () => {
    const state = reduce([...TO_QUESTIONS, LANDING, ...VOICE_ON, confirmAsked('budget', 'quote')]);
    expect([state.questionIndex, state.values.budget, state.pendingConflict?.field]).toEqual([1, '', 'budget']);
  });

  // @unit[journey-reducer]
  it('a skip stores the empty string and moves on (REQ-0050 happy, REQ-0051 edge)', () => {
    const state = reduce([...TO_QUESTIONS, LANDING, SKIP]);
    expect([state.values.budget, state.questionIndex]).toEqual(['', 2]);
  });

  // @unit[journey-reducer]
  it('a skip keeps the other answers intact (REQ-0050 error, REQ-0138 error)', () => {
    const ecommerce: JourneyEvent = { type: 'option-chosen', field: 'projectType', code: 'ecommerce' };
    const { values, questionIndex } = reduce([...TO_QUESTIONS, ecommerce, SKIP, SKIP]);
    const kept = [values.projectType, values.email, values.name];
    expect([...kept, questionIndex]).toEqual(['ecommerce', 'ana@example.com', 'Ana', 3]);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('an off-catalog code is refused without changing the form (REQ-0052 error)', () => {
    const before = reduce(TO_QUESTIONS);
    const after = journeyReducer(before, { type: 'option-chosen', field: 'projectType', code: 'crypto' });
    expect([after.values.projectType, after.questionIndex, after.step]).toEqual(['', 0, 'question']);
  });

  // @unit[journey-reducer]
  it('a code of the active catalog is accepted exactly (REQ-0052 happy)', () => {
    const automation: JourneyEvent = { type: 'option-chosen', field: 'projectType', code: 'automation' };
    expect(reduce([...TO_QUESTIONS, automation]).values.projectType).toBe('automation');
  });

  // @unit[journey-reducer]
  it('walks projectType, budget, timeline, industry, then message (REQ-0053 happy, REQ-0123 happy)', () => {
    const choices: JourneyEvent[] = [
      { type: 'option-chosen', field: 'projectType', code: 'landing' },
      { type: 'option-chosen', field: 'budget', code: 'quote' },
      { type: 'option-chosen', field: 'timeline', code: 'flexible' },
      { type: 'option-chosen', field: 'industry', code: 'tech' },
    ];
    const states = [reduce(TO_QUESTIONS)];
    for (const event of choices) states.push(journeyReducer(states[states.length - 1], event));
    const positions = states.map((state) => (state.step === 'message' ? 'message' : state.questionIndex));
    expect(positions).toEqual([0, 1, 2, 3, 'message']);
  });

  // @unit[journey-reducer]
  it('skipping industry, the last question (index 3, the maximum), opens message (REQ-0053 edge)', () => {
    const atIndustry = reduce([...TO_QUESTIONS, SKIP, SKIP, SKIP]);
    const after = journeyReducer(atIndustry, SKIP);
    expect([atIndustry.questionIndex, after.step]).toEqual([3, 'message']);
  });

  // @unit[journey-reducer]
  it('never moves the active question index past 3: after industry the step is message (just outside the range)', () => {
    const after = reduce([...TO_QUESTIONS, SKIP, SKIP, SKIP, HEALTH]);
    expect([after.step, after.questionIndex <= 3, after.values.industry]).toEqual(['message', true, 'health']);
  });

  // @unit[journey-reducer]
  it('all four questions can be skipped, reaching message with four empty values (REQ-0138 happy, REQ-0123 error)', () => {
    const { step, values } = reduce(TO_MESSAGE);
    const answers = [values.projectType, values.budget, values.timeline, values.industry];
    expect([step, ...answers]).toEqual(['message', '', '', '', '']);
  });

  // @unit[journey-reducer]
  it('answering a question never starts a submission and works without voice (REQ-0055)', () => {
    const { values, mode, pendingAttempt, voiceGeneration } = reduce([...TO_QUESTIONS, LANDING]);
    expect([values.projectType, mode, pendingAttempt, voiceGeneration]).toEqual(['landing', 'capture', null, 0]);
  });

  /** D2 ⚠ (assumed): a question already answered by voice is skipped over when the flow reaches it. */
  // @unit[journey-reducer]
  it('skips over budget when voice answered it before the flow reached it (D2)', () => {
    const state = reduce([...TO_QUESTIONS, ...VOICE_ON, applied('budget', 'quote'), LANDING]);
    expect([state.values.budget, state.questionIndex]).toEqual(['quote', 2]);
  });

  /** D2 (assumed): a voice value for a step already passed updates that value without moving the step. */
  // @unit[journey-reducer]
  it('updates the email from voice while a question is active, without moving the step (D2)', () => {
    const state = reduce([...TO_QUESTIONS, ...VOICE_ON, applied('email', 'otra@example.com')]);
    expect([state.values.email, state.step, state.questionIndex]).toEqual(['otra@example.com', 'question', 0]);
  });
});

describe('journey-reducer — message, review and correction', () => {
  // @unit[journey-reducer]
  it('review requested saves message.trim() and enters review (REQ-0058 happy)', () => {
    const state = reduce([...TO_MESSAGE, type('message', '  Quiero una tienda.  '), REVIEW]);
    expect([state.mode, state.values.message]).toEqual(['review', 'Quiero una tienda.']);
  });

  // @unit[journey-reducer]
  it('a message of only spaces is saved as the empty string (REQ-0058 error)', () => {
    const state = reduce([...TO_MESSAGE, type('message', '   '), REVIEW]);
    expect([state.mode, state.values.message]).toEqual(['review', '']);
  });

  // @unit[journey-reducer]
  it('a correction returns to capture, step correction, keeping the nine values (REQ-0060 happy, REQ-0140 happy)', () => {
    const inReview = reduce([...TO_QUESTIONS, LANDING, SKIP, SKIP, SKIP, type('message', 'Hola'), REVIEW]);
    const state = journeyReducer(inReview, CORRECT);
    expect([state.mode, state.step, state.values]).toEqual(['capture', 'correction', inReview.values]);
  });

  // @unit[journey-reducer]
  it('a correction does not restart voice that was active before (REQ-0060 edge, REQ-0116, REQ-0155 error)', () => {
    const state = reduce([...TO_MESSAGE, ...VOICE_ON, closed('review'), REVIEW, CORRECT]);
    expect([state.mode, state.step, state.voiceGeneration]).toEqual(['capture', 'correction', 1]);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('a review after a correction with an empty name stays in capture with Requerido (REQ-0061 error)', () => {
    const state = reduce([...TO_REVIEW, CORRECT, type('name', '  '), REVIEW]);
    expect([state.mode, state.step, state.errors.name]).toEqual(['capture', 'correction', 'required']);
  });

  // @unit[journey-reducer] @security[input-validation]
  it('a review after a correction with a malformed email stays in capture with Email inválido (REQ-0061 error)', () => {
    const state = reduce([...TO_REVIEW, CORRECT, type('email', 'ana@localhost'), REVIEW]);
    expect([state.mode, state.errors.email]).toEqual(['capture', 'invalid_email']);
  });

  // @unit[journey-reducer]
  it('a review after a correction with valid required fields enters review (REQ-0061 happy, REQ-0140 happy)', () => {
    const state = reduce([...TO_REVIEW, CORRECT, type('company', 'Nueva SA'), REVIEW]);
    expect([state.mode, state.values.company]).toEqual(['review', 'Nueva SA']);
  });

  // @unit[journey-reducer]
  it('editing in correction never opens review by itself, even when it clears an error (REQ-0062)', () => {
    const withError = reduce([...TO_REVIEW, CORRECT, type('name', ''), REVIEW]);
    const refused = withError.errors.name;
    const { mode, step, errors } = journeyReducer(withError, type('name', 'Ana'));
    expect([refused, mode, step, errors.name]).toEqual(['required', 'capture', 'correction', undefined]);
  });

  // @unit[journey-reducer]
  it('a review saves name.trim(), email.trim() and message.trim() and keeps the optional answers (REQ-0063)', () => {
    const state = reduce([
      ...TO_QUESTIONS,
      LANDING,
      SKIP,
      SKIP,
      SKIP,
      REVIEW,
      CORRECT,
      type('name', '  Ana  '),
      type('email', ' ana@example.com '),
      type('message', ' Hola '),
      REVIEW,
    ]);
    const { mode, values } = state;
    const trimmed = [values.name, values.email, values.message];
    expect([mode, ...trimmed, values.projectType]).toEqual(['review', 'Ana', 'ana@example.com', 'Hola', 'landing']);
  });

  /** D5 (assumed): in correction a catalog choice does not move any step. */
  // @unit[journey-reducer]
  it('a catalog choice in correction stores the code and stays on correction (D5)', () => {
    const state = reduce([...TO_REVIEW, CORRECT, HEALTH]);
    expect([state.values.industry, state.mode, state.step]).toEqual(['health', 'capture', 'correction']);
  });

  // @unit[journey-reducer]
  it('keeps the fields across repeated corrections and reviews (REQ-0065 edge)', () => {
    const once = reduce([...TO_REVIEW, CORRECT, REVIEW]);
    const twice = reduce([CORRECT, REVIEW, CORRECT, REVIEW], once);
    expect([twice.mode, twice.values]).toEqual(['review', reduce(TO_REVIEW).values]);
  });

  // @unit[journey-reducer]
  it('the brief can be sent without any correction (REQ-0065 happy, REQ-0140 error)', () => {
    expect(reduce(TO_SUBMITTING).mode).toBe('submitting');
  });

  // @unit[journey-reducer]
  it('a send confirmation while capture is active is ignored (REQ-0064 edge)', () => {
    const state = reduce([...TO_MESSAGE, SUBMIT]);
    expect([state.mode, state.attempt, state.pendingAttempt, state.step]).toEqual(['capture', 0, null, 'message']);
  });

  // @unit[journey-reducer]
  it('a review requested while voice is active is not accepted until the session is closed (REQ-0207, REQ-0066 happy)', () => {
    const active = reduce([...TO_MESSAGE, ...VOICE_ON]);
    const refused = journeyReducer(active, REVIEW);
    const accepted = reduce([closed('review'), REVIEW], active);
    expect([refused.mode, accepted.mode]).toEqual(['voice-active', 'review']);
  });

  // @unit[journey-reducer]
  it('a review requested while voice is starting is not accepted until the start is closed (REQ-0207 error)', () => {
    const starting = reduce([...TO_MESSAGE, MIC]);
    expect([starting.mode, journeyReducer(starting, REVIEW).mode]).toEqual(['voice-starting', 'voice-starting']);
  });

  // @unit[journey-reducer]
  it('a late voice proposal in review neither changes nor queues anything (REQ-0066 error, REQ-0101 error)', () => {
    const inReview = reduce([...TO_MESSAGE, ...VOICE_ON, closed('review'), REVIEW]);
    const events: JourneyEvent[] = [
      applied('name', 'Otro'),
      confirmAsked('email', 'x@example.com'),
      applied('name', 'Otro', 2),
    ];
    expect([inReview.mode, reduce(events, inReview)]).toEqual(['review', inReview]);
  });
});

describe('journey-reducer — submission (attempt number 0..2^53-1)', () => {
  // @unit[journey-reducer]
  it('a send confirmed from review enters submitting with attempt 1, the first after the minimum 0 (REQ-0067 happy, REQ-0064 happy)', () => {
    const state = reduce(TO_SUBMITTING);
    expect([state.mode, state.attempt, state.pendingAttempt]).toEqual(['submitting', 1, 1]);
  });

  // @unit[journey-reducer]
  it('a second press while submitting is ignored: no new attempt (REQ-0067 error, REQ-0130 error)', () => {
    const state = reduce([...TO_SUBMITTING, SUBMIT]);
    expect([state.mode, state.attempt, state.pendingAttempt]).toEqual(['submitting', 1, 1]);
  });

  // @unit[journey-reducer]
  it('a 202 of the current attempt is accepted (REQ-0068 happy)', () => {
    const state = reduce([...TO_SUBMITTING, resolved({ kind: 'accepted' })]);
    expect([state.mode, state.pendingAttempt]).toEqual(['accepted', null]);
  });

  // @unit[journey-reducer]
  it('a 4xx of the current attempt is not an acceptance: review with the result, brief kept (REQ-0068 error, REQ-0194 error)', () => {
    const before = reduce(TO_SUBMITTING);
    const rejection: Outcome = { kind: 'rejected', fields: ['email'] };
    const state = journeyReducer(before, resolved(rejection));
    expect([state.mode, state.lastOutcome, state.values]).toEqual(['review', rejection, before.values]);
  });

  // @unit[journey-reducer]
  it('after a rejection the send is refused until a correction and a new review (REQ-0070 happy)', () => {
    const rejected = reduce([...TO_SUBMITTING, resolved({ kind: 'rejected', fields: [] })]);
    const refused = journeyReducer(rejected, SUBMIT);
    const resent = reduce([CORRECT, REVIEW, SUBMIT], rejected);
    expect([refused.mode, refused.attempt, resent.mode, resent.attempt]).toEqual(['review', 1, 'submitting', 2]);
  });

  // @unit[journey-reducer]
  it.each([
    ['failed', { kind: 'failed', status: 502 }],
    ['timeout', { kind: 'timeout' }],
    ['network', { kind: 'network' }],
  ] as const)(
    'after a %s the brief is kept and the pending lock released (REQ-0072 happy, REQ-0144 happy)',
    (_label, outcome) => {
      const before = reduce(TO_SUBMITTING);
      const { mode, pendingAttempt, values, lastOutcome } = journeyReducer(before, resolved(outcome));
      expect([mode, pendingAttempt, values, lastOutcome]).toEqual(['review', null, before.values, outcome]);
    },
  );

  // @unit[journey-reducer]
  it('after a technical failure the same brief is sent again as a new attempt, unchanged (REQ-0070 error, REQ-0072 error, REQ-0143 happy, REQ-0082)', () => {
    const failed = reduce([...TO_SUBMITTING, resolved({ kind: 'timeout' })]);
    const { mode, attempt, pendingAttempt, values } = journeyReducer(failed, SUBMIT);
    expect([mode, attempt, pendingAttempt, values]).toEqual(['submitting', 2, 2, failed.values]);
  });

  // @unit[journey-reducer]
  it('after a failure nothing is retried without a new press (REQ-0143 error)', () => {
    const failed = reduce([...TO_SUBMITTING, resolved({ kind: 'network' })]);
    expect([failed.mode, failed.attempt, failed.pendingAttempt]).toEqual(['review', 1, null]);
  });

  // @unit[journey-reducer]
  it('drops the late answer of a superseded attempt while the current one is pending (REQ-0077, REQ-0144 error)', () => {
    const second = reduce([...TO_SUBMITTING, resolved({ kind: 'timeout' }), SUBMIT]);
    const late = journeyReducer(second, resolved({ kind: 'accepted' }, 1));
    expect([late.mode, late.pendingAttempt, late]).toEqual(['submitting', 2, second]);
  });

  // @unit[journey-reducer]
  it('an acceptance is terminal: no correction, edit, send or voice changes it (REQ-0075)', () => {
    const accepted = reduce([...TO_SUBMITTING, resolved({ kind: 'accepted' })]);
    const events: JourneyEvent[] = [CORRECT, type('name', 'Otro'), SUBMIT, MIC, REVIEW];
    expect([accepted.mode, reduce(events, accepted)]).toEqual(['accepted', accepted]);
  });

  // @unit[journey-reducer]
  it('refuses a new attempt at the top of the attempt range, 2^53 - 1 (just outside)', () => {
    const atTop = { ...reduce(TO_REVIEW), attempt: MAX };
    const state = journeyReducer(atTop, SUBMIT);
    expect([state.mode, state.attempt]).toEqual(['review', MAX]);
  });

  // @unit[journey-reducer]
  it('reaches the top of the attempt range, 2^53 - 1, from the value below it', () => {
    const below = { ...reduce(TO_REVIEW), attempt: MAX - 1 };
    const state = journeyReducer(below, SUBMIT);
    expect([state.mode, state.attempt, state.pendingAttempt]).toEqual(['submitting', MAX, MAX]);
  });

  // @unit[journey-reducer]
  it('no voice event moves the brief to submitting: only the visitor sends (REQ-0125, REQ-0159 error)', () => {
    const inReview = reduce([...TO_MESSAGE, ...VOICE_ON, closed('review'), REVIEW]);
    const ready: JourneyEvent = { type: 'voice-ready', generation: 1 };
    const state = reduce([applied('message', 'envía ya'), ready, answered('ok')], inReview);
    expect([state.mode, state.attempt]).toEqual(['review', 0]);
  });
});

describe('journey-reducer — voice start and generation (voice session generation 0..2^53-1)', () => {
  // @unit[journey-reducer]
  it('a mic press in capture enters voice-starting with generation 1 (REQ-0083 happy, REQ-0148 happy)', () => {
    const state = reduce([MIC]);
    expect([state.mode, state.voiceGeneration]).toEqual(['voice-starting', 1]);
  });

  // @unit[journey-reducer]
  it('a second mic press while starting is ignored: no second activation (REQ-0083 error, REQ-0117 error)', () => {
    const state = reduce([MIC, MIC]);
    expect([state.mode, state.voiceGeneration]).toEqual(['voice-starting', 1]);
  });

  // @unit[journey-reducer]
  it('voice-ready of the current generation enters voice-active (REQ-0089 happy, REQ-0149 happy)', () => {
    expect(reduce(VOICE_ON).mode).toBe('voice-active');
  });

  // @unit[journey-reducer]
  it('voice-ready of another generation is dropped: not active yet (REQ-0089 error)', () => {
    const state = reduce([MIC, { type: 'voice-ready', generation: 2 }, { type: 'voice-ready', generation: 0 }]);
    expect([state.mode, state.voiceGeneration]).toEqual(['voice-starting', 1]);
  });

  // @unit[journey-reducer]
  it('a start failure returns to capture with the manual data kept and a recoverable error (REQ-0084, REQ-0091, REQ-0112)', () => {
    const state = reduce([...TO_EMAIL, type('email', 'ana@'), MIC, closed('failure', 1, 'mic_denied')]);
    const { mode, step, values, voiceError } = state;
    const error = { cause: 'failure', code: 'mic_denied' };
    expect([mode, step, values.email, voiceError]).toEqual(['capture', 'email', 'ana@', error]);
  });

  // @unit[journey-reducer]
  it('a new mic press after a close starts generation 2 (REQ-0117 happy, REQ-0157)', () => {
    const state = reduce([...VOICE_ON, closed('visitor'), MIC]);
    expect([state.mode, state.voiceGeneration]).toEqual(['voice-starting', 2]);
  });

  // @unit[journey-reducer]
  it('refuses a new session at the top of the generation range, 2^53 - 1 (just outside)', () => {
    const atTop = { ...initialJourneyState(), voiceGeneration: MAX };
    const state = journeyReducer(atTop, MIC);
    expect([state.mode, state.voiceGeneration]).toEqual(['capture', MAX]);
  });

  // @unit[journey-reducer]
  it('reaches the top of the generation range, 2^53 - 1, from the value below it', () => {
    const below = { ...initialJourneyState(), voiceGeneration: MAX - 1 };
    const state = journeyReducer(below, MIC);
    expect([state.mode, state.voiceGeneration]).toEqual(['voice-starting', MAX]);
  });

  // @unit[journey-reducer]
  it('ignores a mic press in review (REQ-0116 error, REQ-0155)', () => {
    const inReview = reduce(TO_REVIEW);
    expect([inReview.mode, journeyReducer(inReview, MIC)]).toEqual(['review', inReview]);
  });
});

describe('journey-reducer — voice values, conflicts and close', () => {
  const CONFLICT: JourneyEvent[] = [type('company', 'Mía'), ...VOICE_ON, confirmAsked('company', 'Otra')];

  // @unit[journey-reducer]
  it('a voice value and a typed value update the same brief values (REQ-0122 happy)', () => {
    const state = reduce([...VOICE_ON, applied('company', 'Acme'), type('phone', '5512')]);
    expect([state.values.company, state.values.phone]).toEqual(['Acme', '5512']);
  });

  /** D3 (assumed): a field is manually edited from the visitor's first input on it. */
  // @unit[journey-reducer]
  it('marks a typed field as manually edited (D3)', () => {
    const state = reduce([type('company', 'Acme')]);
    expect([state.manualEdits.includes('company'), state.manualEdits.includes('name')]).toEqual([true, false]);
  });

  // @unit[journey-reducer]
  it('a confirmation request stores the pending conflict and changes no value (REQ-0098)', () => {
    const state = reduce(CONFLICT);
    const pending = { generation: 1, callId: 'call-1', field: 'company', value: 'Otra' };
    expect([state.values.company, state.pendingConflict]).toEqual(['Mía', pending]);
  });

  /** D3 (assumed): an accepted voice replacement ends the manual mark of its field. */
  // @unit[journey-reducer]
  it('an accepted replacement applies the value, clears the conflict and the manual mark (REQ-0098 happy, D3)', () => {
    const state = reduce([...CONFLICT, applied('company', 'Otra'), answered('ok')]);
    const { values, pendingConflict, manualEdits } = state;
    expect([values.company, pendingConflict, manualEdits.includes('company')]).toEqual(['Otra', null, false]);
  });

  // @unit[journey-reducer]
  it('a kept manual value stays and the conflict ends (REQ-0098 error, REQ-0152 happy)', () => {
    const state = reduce([...CONFLICT, answered('rejected')]);
    const { values, pendingConflict, manualEdits } = state;
    expect([values.company, pendingConflict, manualEdits.includes('company')]).toEqual(['Mía', null, true]);
  });

  /** D6 (assumed): one confirmation at a time; the older call's answer never clears the newer one. */
  // @unit[journey-reducer]
  it('a new confirmation replaces the pending one, and the older answer does not clear it (D6)', () => {
    const state = reduce([
      type('company', 'Mía'),
      type('phone', '5512'),
      ...VOICE_ON,
      confirmAsked('company', 'Otra', 1, 'call-1'),
      confirmAsked('phone', '5599', 1, 'call-2'),
      answered('rejected', 1, 'call-1'),
    ]);
    expect(state.pendingConflict).toEqual({ generation: 1, callId: 'call-2', field: 'phone', value: '5599' });
  });

  // @unit[journey-reducer]
  it('a close by failure cancels the pending confirmation and keeps the manual value (REQ-0092 happy)', () => {
    const state = reduce([...CONFLICT, closed('failure', 1, 'channel_error')]);
    expect([state.mode, state.pendingConflict, state.values.company]).toEqual(['capture', null, 'Mía']);
  });

  // @unit[journey-reducer]
  it('an acceptance arriving after the close is not applied (REQ-0092 error, REQ-0107 error, REQ-0110 error, REQ-0152 error)', () => {
    const afterClose = reduce([...CONFLICT, closed('visitor')]);
    const late = reduce([applied('company', 'Otra'), answered('ok')], afterClose);
    expect([late.values.company, late]).toEqual(['Mía', afterClose]);
  });

  // @unit[journey-reducer]
  it('a close by the visitor cancels the pending confirmation and keeps the manual value (REQ-0107 happy, REQ-0110 happy)', () => {
    const state = reduce([type('name', 'Ana'), ...VOICE_ON, confirmAsked('name', 'Ana María'), closed('visitor')]);
    expect([state.pendingConflict, state.values.name, state.voiceError]).toEqual([null, 'Ana', null]);
  });

  // @unit[journey-reducer]
  it('a channel error keeps the values already applied and shows a recoverable error (REQ-0102 happy)', () => {
    const applies = [applied('name', 'Ana'), applied('company', 'Acme')];
    const { mode, values, voiceError } = reduce([...VOICE_ON, ...applies, closed('failure', 1, 'channel_error')]);
    const error = { cause: 'failure', code: 'channel_error' };
    expect([mode, values.name, values.company, voiceError]).toEqual(['capture', 'Ana', 'Acme', error]);
  });

  // @unit[journey-reducer]
  it('a GoAway returns to capture with a recoverable error (REQ-0112 happy)', () => {
    const state = reduce([...VOICE_ON, closed('go_away')]);
    expect([state.mode, state.voiceError]).toEqual(['capture', { cause: 'go_away' }]);
  });

  // @unit[journey-reducer]
  it('a close in capture leaves manual writing available on the same step and does not open review (REQ-0111 happy, REQ-0102 error)', () => {
    const state = reduce([...TO_MESSAGE, ...VOICE_ON, closed('visitor'), type('message', 'sigo escribiendo')]);
    expect([state.mode, state.step, state.values.message]).toEqual(['capture', 'message', 'sigo escribiendo']);
  });

  // @unit[journey-reducer]
  it('after a close, the manual path completes the brief without reactivating voice (REQ-0120, REQ-0155 happy)', () => {
    const state = reduce([...VOICE_ON, closed('visitor'), ...TO_REVIEW]);
    expect([state.mode, state.voiceGeneration]).toEqual(['review', 1]);
  });

  // @unit[journey-reducer]
  it('a call of a closed session is dropped while a new session is active; the new one applies (REQ-0100, REQ-0115)', () => {
    const second = reduce([...VOICE_ON, closed('visitor'), MIC, { type: 'voice-ready', generation: 2 }]);
    const stale = journeyReducer(second, applied('name', 'Viejo', 1));
    const fresh = journeyReducer(second, applied('name', 'Nuevo', 2));
    expect([stale, fresh.values.name]).toEqual([second, 'Nuevo']);
  });

  // @unit[journey-reducer]
  it('a close of another generation is dropped (REQ-0115)', () => {
    const active = reduce(VOICE_ON);
    const late = journeyReducer(active, closed('failure', 7, 'channel_error'));
    expect([active.mode, late]).toEqual(['voice-active', active]);
  });

  // @unit[journey-reducer]
  it('the manual path alone reaches acceptance without any voice event (REQ-0160 happy, REQ-0034 error, REQ-0043 error)', () => {
    const state = reduce([...TO_SUBMITTING, resolved({ kind: 'accepted' })]);
    expect([state.mode, state.voiceGeneration]).toEqual(['accepted', 0]);
  });
});
