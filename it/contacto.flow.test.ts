/**
 * Integration test of flow contacto (docs/diagrams/contacto.sequence.json, contacto.invariants.yaml).
 *
 * @flow[contacto]
 *
 * Follows the flow's messages across the real components — the frontend, the only component the
 * flow crosses — driven by the scripted visitor, with the in-memory telemetry sink at Faro. The
 * whole product runs (it/support/world.ts); INV-7 also uses the voice path, with the real
 * token-issuer and the scripted Gemini Live session.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - "Enter in the contact inputs" is the screens' Continuar action; the scripted visitor sends it
 *   as `continue`, the action Enter is wired to in capture-form.
 * - REQ-0166 is measured over this file's attempts: one refused (blank name) and one accepted.
 * - REQ-0168 counts each run with Faro failing or never answering whose observable result (journey
 *   state, network calls, voice resources) differs from the run with Faro available, or that does
 *   not finish within 5 s.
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

const open = (faroMode: SinkMode = 'available') => openWorld(backends, { faroMode });

describe('contacto — the flow across the frontend', () => {
  it('shows DATOS DE CONTACTO on entry, with name required and phone and company optional (step-1, step-2, INV-1)', () => {
    const world = open();
    const state = world.controller.getState();
    expect([state.mode, state.step]).toEqual(['capture', 'contact']);
    expect(['name="name"', 'name="phone"', 'name="company"'].every((input) => world.page().includes(input))).toBe(true);
  });

  it('stays on contact with Requerido, keeping phone and company, when name.trim() is empty (step-3..5, INV-2)', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '   ' });
    const state = world.controller.getState();
    expect([state.step, state.errors, state.values.phone, state.values.company]).toEqual([
      'contact',
      { name: 'required' },
      BRIEF.phone,
      BRIEF.company,
    ]);
    expect(world.page()).toContain('Requerido');
  });

  it('clears the error on an edit and stays on contact until Continuar is pressed again (step-6, step-7, INV-4)', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    await world.visitor.type('name', BRIEF.name);
    const state = world.controller.getState();
    expect([state.step, state.errors]).toEqual(['contact', {}]);
  });

  it('stores name, phone and company trimmed, blanks as empty, then asks Correo Corporativo (step-8..10, INV-3)', async () => {
    const world = open();
    await world.visitor.fillContact({
      ...BRIEF,
      name: `  ${BRIEF.name} `,
      phone: '   ',
      company: ` ${BRIEF.company} `,
    });
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual(['email', BRIEF.name, '', BRIEF.company]);
  });

  it('runs locally: no request to a function, no voice session, no lead (INV-5, INV-6)', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    await world.visitor.fillContact();
    expect([world.network.calls, world.live.connects, world.outside.webhook.calls]).toEqual([[], [], []]);
  });

  it('clears the name error only with a valid voice value really applied, without moving on (INV-7)', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-blank', 'name', '   ');
    await settle();
    const refused = world.controller.getState();
    session.toolCall('call-valid', 'name', BRIEF.name);
    await settle();
    const applied = world.controller.getState();
    expect([refused.errors, refused.values.name]).toEqual([{ name: 'required' }, '']);
    expect([applied.errors, applied.values.name, applied.step]).toEqual([{}, BRIEF.name, 'contact']);
    expect(session.toolResponses.map((reply) => reply.functionResponses[0]?.response.result)).toEqual(['error', 'ok']);
  });
});

describe('contacto — observability', () => {
  /** @sdoc[REQ-0166] */
  it('emits tbo.contacto.start then tbo.contacto.error in place of tbo.contacto.end, and start then end (REQ-0166)', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    await world.visitor.fillContact();
    const events = eventsOf(world.faro.events, 'contacto');
    const expected = [
      { event: 'tbo.contacto.start' },
      { event: 'tbo.contacto.error', outcome: 'required' },
      { event: 'tbo.contacto.start' },
      { event: 'tbo.contacto.end' },
    ];
    const share = emittedShare(events, expected, 'REQ-0166');
    recordMeasurement('contacto', 'REQ-0166', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0166' })),
    );
    const [refused, refusal, accepted, acceptance] = events.map((event) => event.correlation_id);
    expect([refused === refusal, accepted === acceptance, refused !== accepted]).toEqual([true, true, true]);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0168] */
  it('keeps the same result, without waiting, when Faro fails or never answers (REQ-0168)', async () => {
    const altered = await countAlterations(async (mode) => {
      const world = open(mode);
      await world.visitor.fillContact({ ...BRIEF, name: '' });
      await world.visitor.fillContact();
      return observable(world, world.outside);
    });
    recordMeasurement('contacto', 'REQ-0168', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
