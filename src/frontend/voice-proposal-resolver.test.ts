// @unit[voice-proposal-resolver]
// Unit tests of voice-proposal-resolver (docs/design/frontend.md), written before the code.
// Requirements: REQ-0054 (off-catalog update changes nothing), REQ-0095 (an error never claims a
// save), REQ-0097 (valid, no manual edit: apply, trimmed), REQ-0098 (manual edit: confirm),
// REQ-0099 (unknown field or invalid value: error), REQ-0106 (exact codes, never mapped),
// REQ-0153 (text trimmed; a blank name refused), REQ-0162 (evaluated before any update). D3.
// Interface voice-channel crosses the trust boundary: every llenar_campo call is validated
// (known field, type, length) — template input-validation (threat voice-channel T).
//
// The state is written literally, in the shape the journey-reducer stub declares; field-validator
// and field-catalog run for real (calls: [field-validator]).
import { describe, expect, it } from 'vitest';
import type { JourneyState } from './journey-reducer';
import { resolveVoiceProposal } from './voice-proposal-resolver';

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

function voiceActive(overrides: Partial<JourneyState> = {}): JourneyState {
  return {
    mode: 'voice-active',
    step: 'contact',
    questionIndex: 0,
    values: EMPTY,
    errors: {},
    manualEdits: [],
    pendingConflict: null,
    voiceGeneration: 1,
    voiceError: null,
    attempt: 0,
    pendingAttempt: null,
    lastOutcome: null,
    ...overrides,
  };
}

const call = (campo: unknown, valor: unknown) => ({ id: 'call-7', campo, valor });
const UNKNOWN_FIELD = { kind: 'error', reason: 'unknown_field' };
const INVALID_VALUE = { kind: 'error', reason: 'invalid_value' };

describe('voice-proposal-resolver — apply (REQ-0097, REQ-0153, REQ-0162)', () => {
  // @unit[voice-proposal-resolver]
  it('applies a valid name for a field not manually edited', () => {
    const decision = resolveVoiceProposal(voiceActive(), call('name', 'Ana'));
    expect(decision).toEqual({ kind: 'apply', field: 'name', value: 'Ana' });
  });

  // @unit[voice-proposal-resolver]
  it('applies the trimmed text, never the raw one (REQ-0097 error, REQ-0153 happy)', () => {
    const decision = resolveVoiceProposal(voiceActive(), call('company', '   Acme SA  '));
    expect(decision).toEqual({ kind: 'apply', field: 'company', value: 'Acme SA' });
  });

  // @unit[voice-proposal-resolver]
  it('applies email.trim() with the case kept', () => {
    const decision = resolveVoiceProposal(voiceActive(), call('email', ' Ana@Example.COM '));
    expect(decision).toEqual({ kind: 'apply', field: 'email', value: 'Ana@Example.COM' });
  });

  // @unit[voice-proposal-resolver]
  it.each([
    ['projectType', 'landing'],
    ['budget', 'quote'],
    ['timeline', '3to6'],
    ['industry', 'realestate'],
  ])('recognizes the exact approved code %s = %j (REQ-0106 happy)', (campo, valor) => {
    const decision = resolveVoiceProposal(voiceActive(), call(campo, valor));
    expect(decision).toEqual({ kind: 'apply', field: campo, value: valor });
  });

  /** D3 (assumed): a voice value equal to the current one is applied as ok, with no conflict. */
  // @unit[voice-proposal-resolver]
  it('applies, without asking, a value equal to the manually edited one (D3)', () => {
    const state = voiceActive({ values: { ...EMPTY, company: 'Acme' }, manualEdits: ['company'] });
    const decision = resolveVoiceProposal(state, call('company', ' Acme '));
    expect(decision).toEqual({ kind: 'apply', field: 'company', value: 'Acme' });
  });

  // @unit[voice-proposal-resolver]
  it('applies a value for an edited field other than the proposed one: only the proposed field counts', () => {
    const state = voiceActive({ values: { ...EMPTY, name: 'Ana' }, manualEdits: ['name'] });
    const decision = resolveVoiceProposal(state, call('phone', '5512'));
    expect(decision).toEqual({ kind: 'apply', field: 'phone', value: '5512' });
  });
});

describe('voice-proposal-resolver — confirm (REQ-0098)', () => {
  // @unit[voice-proposal-resolver]
  it('asks the visitor before replacing a manually edited value', () => {
    const state = voiceActive({ values: { ...EMPTY, name: 'Ana' }, manualEdits: ['name'] });
    const decision = resolveVoiceProposal(state, call('name', 'Ana María'));
    expect(decision).toEqual({ kind: 'confirm', field: 'name', value: 'Ana María' });
  });

  // @unit[voice-proposal-resolver]
  it('asks with the normalized value', () => {
    const state = voiceActive({ values: { ...EMPTY, message: 'Hola' }, manualEdits: ['message'] });
    const decision = resolveVoiceProposal(state, call('message', '  Otro texto  '));
    expect(decision).toEqual({ kind: 'confirm', field: 'message', value: 'Otro texto' });
  });

  // @unit[voice-proposal-resolver]
  it('asks before replacing a manually chosen catalog code', () => {
    const state = voiceActive({ step: 'question', values: { ...EMPTY, budget: 'lt10k' }, manualEdits: ['budget'] });
    const decision = resolveVoiceProposal(state, call('budget', 'quote'));
    expect(decision).toEqual({ kind: 'confirm', field: 'budget', value: 'quote' });
  });
});

describe('voice-proposal-resolver — error (REQ-0054, REQ-0095, REQ-0099, REQ-0106, REQ-0153)', () => {
  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each(['password', 'nombre', 'Email', '', '__proto__', 'constructor'])(
    'refuses the unknown field %j as unknown_field',
    (campo) => {
      expect(resolveVoiceProposal(voiceActive(), call(campo, 'x'))).toEqual(UNKNOWN_FIELD);
    },
  );

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each([
    ['a number', 3],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['name']],
    ['an object', { toString: () => 'name' }],
  ])('refuses a campo that is not a string (%s) as unknown_field', (_label, campo) => {
    expect(resolveVoiceProposal(voiceActive(), call(campo, 'Ana'))).toEqual(UNKNOWN_FIELD);
  });

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each([
    ['a number', 42],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['Ana']],
    ['an object', { value: 'Ana' }],
    ['a boolean', true],
  ])('refuses a valor that is not a string (%s) as invalid_value', (_label, valor) => {
    expect(resolveVoiceProposal(voiceActive(), call('name', valor))).toEqual(INVALID_VALUE);
  });

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each(['', '   ', '\t\n'])(
    'refuses a name blank after trim (%j) as invalid_value (REQ-0099 error, REQ-0153 error)',
    (valor) => {
      expect(resolveVoiceProposal(voiceActive(), call('name', valor))).toEqual(INVALID_VALUE);
    },
  );

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each(['usuario@localhost', 'ana', 'ana@@example.com', ''])(
    'refuses the email %j as invalid_value (REQ-0099 error)',
    (valor) => {
      expect(resolveVoiceProposal(voiceActive(), call('email', valor))).toEqual(INVALID_VALUE);
    },
  );

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each([
    ['projectType', 'crypto'],
    ['projectType', 'Landing Page'],
    ['projectType', 'LANDING'],
    ['budget', 'landing'],
    ['industry', 'Salud'],
  ])(
    'refuses %s = %j, off its catalog, without normalizing it (REQ-0054 happy, REQ-0106 error, REQ-0162 error)',
    (campo, valor) => {
      expect(resolveVoiceProposal(voiceActive(), call(campo, valor))).toEqual(INVALID_VALUE);
    },
  );

  // @unit[voice-proposal-resolver] @security[input-validation]
  it.each([
    ['name', 121],
    ['phone', 41],
    ['company', 121],
    ['message', 4001],
  ] as const)('refuses %s just above its limit (%i code units) as invalid_value', (campo, length) => {
    expect(resolveVoiceProposal(voiceActive(), call(campo, 'x'.repeat(length)))).toEqual(INVALID_VALUE);
  });

  // @unit[voice-proposal-resolver]
  it.each([
    ['name', 120],
    ['phone', 40],
    ['company', 120],
    ['message', 4000],
  ] as const)('applies %s at its limit (%i code units)', (campo, length) => {
    const decision = resolveVoiceProposal(voiceActive(), call(campo, 'x'.repeat(length)));
    expect(decision).toEqual({ kind: 'apply', field: campo, value: 'x'.repeat(length) });
  });

  /** REQ-0095: an error is never a claim that the value was saved — it names no field and no value. */
  // @unit[voice-proposal-resolver] @security[input-validation]
  it('answers an invalid value with exactly kind and reason, carrying no value', () => {
    const decision = resolveVoiceProposal(voiceActive(), call('email', 'CANARY-not-an-email'));
    expect([decision, JSON.stringify(decision).includes('CANARY')]).toEqual([INVALID_VALUE, false]);
  });

  /** A manual edit does not turn an invalid proposal into a confirmation. */
  // @unit[voice-proposal-resolver] @security[input-validation]
  it('refuses an invalid value for a manually edited field as an error, not a confirmation', () => {
    const state = voiceActive({ values: { ...EMPTY, email: 'ana@example.com' }, manualEdits: ['email'] });
    expect(resolveVoiceProposal(state, call('email', 'no-valido'))).toEqual(INVALID_VALUE);
  });

  // @unit[voice-proposal-resolver]
  it('leaves the state it reads unchanged (REQ-0099: no mutation)', () => {
    const state = voiceActive({ values: { ...EMPTY, name: 'Ana' }, manualEdits: ['name'] });
    const snapshot = JSON.stringify(state);
    const decision = resolveVoiceProposal(state, call('name', 'Otro'));
    expect([decision.kind, JSON.stringify(state)]).toEqual(['confirm', snapshot]);
  });
});
