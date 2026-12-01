/**
 * Integration test of flow preguntas-proyecto (docs/diagrams/preguntas-proyecto.sequence.json,
 * preguntas-proyecto.invariants.yaml).
 *
 * @flow[preguntas-proyecto]
 *
 * Follows the flow's messages across the real components — the frontend, the only component the
 * flow crosses — driven by the scripted visitor, with the in-memory telemetry sink at Faro. The
 * whole product runs (it/support/world.ts); INV-9 and the error event of REQ-0172 use the voice
 * path, with the real token-issuer and the scripted Gemini Live session.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - GlassSelect's opening, closing and keyboard (segment 1, INV-2, INV-6, INV-11) change no journey
 *   state and cross no interface: they are the unit tests' (nextSelectView), not repeated here. A
 *   choice reaches the journey as the screens send it, `option-chosen` with the option's code.
 * - REQ-0172's error is the only one D13 defines for the flow: a voice value off the active
 *   question's catalog (`off_catalog`).
 * - REQ-0174 counts as REQ-0168 does in contacto.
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

/** A visitor past contact and email, on the first project question. */
async function atQuestions(faroMode: SinkMode = 'available') {
  const world = openWorld(backends, { faroMode });
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  return world;
}

const position = (world: Awaited<ReturnType<typeof atQuestions>>) => {
  const { step, questionIndex } = world.controller.getState();
  return step === 'question' ? questionIndex : step;
};

describe('preguntas-proyecto — the flow across the frontend', () => {
  it('asks projectType, budget, timeline and industry in order, then the message (step-9..17, INV-1, INV-8)', async () => {
    const world = await atQuestions();
    const seen = [position(world)];
    for (const field of ['projectType', 'budget', 'timeline', 'industry'] as const) {
      await world.visitor.choose(field, BRIEF[field]);
      seen.push(position(world));
    }
    expect(seen).toEqual([0, 1, 2, 3, 'message']);
  });

  it('stores the chosen code, shows its label as a compact row and moves on without Continuar (step-5, step-6, INV-3, INV-4)', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'automation');
    expect([world.controller.getState().values.projectType, position(world)]).toEqual(['automation', 1]);
    expect(world.page()).toContain('Automatización con IA');
  });

  it('stores "" for Prefiero no decir, keeps the earlier answers and moves on; Sin especificar shows at review (step-7, step-8, INV-5)', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'landing');
    await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([values.projectType, values.budget, position(world), world.page().includes('Sin especificar')]).toEqual([
      'landing',
      '',
      2,
      false,
    ]);
    await world.visitor.answerQuestions({ ...BRIEF, budget: '' });
    await world.visitor.review();
    expect(world.page()).toContain('Sin especificar');
  });

  it('changes nothing for a code off the exact catalog (INV-7)', async () => {
    const world = await atQuestions();
    const before = world.controller.getState();
    await world.visitor.choose('projectType', 'Landing Page');
    expect(world.controller.getState()).toBe(before);
  });

  it('refuses a voice value off the active question catalog at once, answering error to its call (INV-9)', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-off', 'projectType', 'Landing Page');
    await settle();
    const { values } = world.controller.getState();
    expect([values.projectType, position(world)]).toEqual(['', 0]);
    expect(session.toolResponses).toEqual([
      { functionResponses: [{ id: 'call-off', name: 'llenar_campo', response: { result: 'error' } }] },
    ]);
  });

  it('runs locally: a choice or a skip sends nothing (INV-10)', async () => {
    const world = await atQuestions();
    await world.visitor.answerQuestions({ ...BRIEF, timeline: '' });
    expect([world.network.calls, world.live.connects, world.outside.webhook.calls]).toEqual([[], [], []]);
  });
});

describe('preguntas-proyecto — observability', () => {
  /** @sdoc[REQ-0172] */
  it('emits tbo.preguntas_proyecto.start and .end per question, .error in place of .end for an off-catalog voice value (REQ-0172)', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-off', 'projectType', 'Landing Page');
    await settle();
    await world.visitor.answerQuestions({ ...BRIEF, budget: '' });
    const events = eventsOf(world.faro.events, 'preguntas_proyecto');
    const expected = [
      { event: 'tbo.preguntas_proyecto.start' },
      { event: 'tbo.preguntas_proyecto.error', outcome: 'off_catalog' },
      { event: 'tbo.preguntas_proyecto.start' },
      { event: 'tbo.preguntas_proyecto.end' },
      { event: 'tbo.preguntas_proyecto.start' },
      { event: 'tbo.preguntas_proyecto.end' },
      { event: 'tbo.preguntas_proyecto.start' },
      { event: 'tbo.preguntas_proyecto.end' },
    ];
    const share = emittedShare(events, expected, 'REQ-0172');
    recordMeasurement('preguntas-proyecto', 'REQ-0172', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0172' })),
    );
    expect(new Set(events.map((event) => event.correlation_id)).size).toBe(4);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0174] */
  it('keeps the same result, without waiting, when Faro fails or never answers (REQ-0174)', async () => {
    const altered = await countAlterations(async (mode) => {
      const world = await atQuestions(mode);
      await world.visitor.answerQuestions({ ...BRIEF, budget: '' });
      return observable(world, world.outside);
    });
    recordMeasurement('preguntas-proyecto', 'REQ-0174', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
