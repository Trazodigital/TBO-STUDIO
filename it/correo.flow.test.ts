/**
 * Integration test of flow correo (docs/diagrams/correo.sequence.json, correo.invariants.yaml).
 *
 * @flow[correo]
 *
 * Follows the flow's messages across the real components — the frontend, the only component the
 * flow crosses — driven by the scripted visitor, with the in-memory telemetry sink at Faro. The
 * whole product runs (it/support/world.ts); INV-9 also uses the voice path, with the real
 * token-issuer and the scripted Gemini Live session.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - The compact row's visual limit (INV-8) is read from the rendered page: the value's element
 *   carries max-width 55% and text-overflow ellipsis while the state keeps the whole value.
 * - REQ-0169 is measured over this file's attempts: blank, malformed, then valid.
 * - REQ-0171 counts as REQ-0168 does in contacto: each run with Faro failing or never answering
 *   whose observable result differs from the run with Faro available, or that does not finish in 5 s.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BRIEF,
  countAlterations,
  emittedShare,
  eventsOf,
  observable,
  openWorld,
  recordMeasurement,
  settle,
  startBackends,
  tearDown,
  type Backends,
  type SinkMode,
} from './support/world';

let backends: Backends;

beforeAll(async () => {
  backends = await startBackends();
});

afterEach(tearDown);

/** A visitor past the contact step, on Correo Corporativo. */
async function atEmail(faroMode: SinkMode = 'available') {
  const world = openWorld(backends, { faroMode });
  await world.visitor.fillContact();
  return world;
}

const LONG_EMAIL = `Ana.Lopez.Directora.Comercial@${'subdominio.'.repeat(6)}Example.com`;

describe('correo — the flow across the frontend', () => {
  it('asks Correo Corporativo after contact, keeping name, phone and company (step-1, INV-1)', async () => {
    const world = await atEmail();
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual([
      'email',
      BRIEF.name,
      BRIEF.phone,
      BRIEF.company,
    ]);
  });

  it('refuses a blank email with Requerido before any format check, without moving on (step-3, step-4, INV-2)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: '   ' });
    const { step, errors } = world.controller.getState();
    expect([step, errors]).toEqual(['email', { email: 'required' }]);
    expect(world.page()).toContain('Requerido');
  });

  it('refuses an email off the agreed pattern with Email inválido, without moving on (step-7, step-8, INV-3)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    const { step, errors } = world.controller.getState();
    expect([step, errors]).toEqual(['email', { email: 'invalid_email' }]);
    expect(world.page()).toContain('Email inválido');
  });

  it('clears the error on an edit and waits for another Continuar (step-5, step-6, step-9, step-10, INV-4, INV-6)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    await world.visitor.type('email', BRIEF.email);
    const { step, errors } = world.controller.getState();
    expect([step, errors]).toEqual(['email', {}]);
  });

  it('stores the trimmed email with its case and moves to projectType, a compact row on top (step-11..13, INV-5, INV-8)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: `  ${LONG_EMAIL} ` });
    const { step, questionIndex, values } = world.controller.getState();
    const page = world.page();
    expect([step, questionIndex, values.email, values.name]).toEqual(['question', 0, LONG_EMAIL, BRIEF.name]);
    expect([
      page.includes(LONG_EMAIL),
      page.includes('max-width:55%'),
      page.includes('text-overflow:ellipsis'),
    ]).toEqual([true, true, true]);
  });

  it('runs locally: no request to a function and no voice session (INV-7)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: '' });
    await world.visitor.fillEmail();
    expect([world.network.calls, world.live.connects]).toEqual([[], []]);
  });

  it('clears the email error only with a valid voice value really applied, without moving on (INV-9)', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-malformed', 'email', 'ana@example');
    await settle();
    const refused = world.controller.getState();
    session.toolCall('call-valid', 'email', BRIEF.email);
    await settle();
    const applied = world.controller.getState();
    expect([refused.errors, refused.values.email]).toEqual([{ email: 'required' }, '']);
    expect([applied.errors, applied.values.email, applied.step]).toEqual([{}, BRIEF.email, 'email']);
  });
});

describe('correo — observability', () => {
  /** @sdoc[REQ-0169] */
  it('emits tbo.correo.start with tbo.correo.error in place of tbo.correo.end per refusal, then start and end (REQ-0169)', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: '' });
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    await world.visitor.fillEmail();
    const events = eventsOf(world.faro.events, 'correo');
    const expected = [
      { event: 'tbo.correo.start' },
      { event: 'tbo.correo.error', outcome: 'required' },
      { event: 'tbo.correo.start' },
      { event: 'tbo.correo.error', outcome: 'invalid_email' },
      { event: 'tbo.correo.start' },
      { event: 'tbo.correo.end' },
    ];
    const share = emittedShare(events, expected, 'REQ-0169');
    recordMeasurement('correo', 'REQ-0169', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0169' })),
    );
    expect(new Set(events.map((event) => event.correlation_id)).size).toBe(3);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0171] */
  it('keeps the same result, without waiting, when Faro fails or never answers (REQ-0171)', async () => {
    const altered = await countAlterations(async (mode) => {
      const world = await atEmail(mode);
      await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
      await world.visitor.fillEmail();
      return observable(world, world.outside);
    });
    recordMeasurement('correo', 'REQ-0171', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
