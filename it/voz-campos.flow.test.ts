/**
 * Integration test of flow voz-campos (docs/diagrams/voz-campos.sequence.json,
 * voz-campos.invariants.yaml).
 *
 * @flow[voz-campos]
 *
 * Follows the flow's messages across the real components: the frontend, driven by the scripted
 * visitor and microphone, exchanges audio and llenar_campo calls with the scripted Gemini Live
 * session it opened through the real token-issuer, and reports to the in-memory telemetry sink at
 * Faro (it/support/world.ts).
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name, args}]`);
 *   what Gemini decides to say or call is not under test.
 * - INV-12 (the tool's payload, fixed in design) is the unit tests'; the catalogs are the real ones.
 * - REQ-0185 is measured over four calls: applied (ok), refused by the visitor (rejected), invalid
 *   (error) and left pending when the visitor turned voice off (cancelled).
 * - REQ-0104 counts as REQ-0168 does in contacto, over a dropped channel.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ASSISTANT_AUDIO,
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
  waitForState,
  type Backends,
  type SinkMode,
} from './support/world';

let backends: Backends;

beforeAll(async () => {
  backends = await startBackends();
});

afterEach(tearDown);

/** A visitor on the contact step with voice active. */
async function speaking(faroMode: SinkMode = 'available') {
  const world = openWorld(backends, { faroMode });
  const session = await world.startVoice();
  return { world, session };
}

const results = (session: Awaited<ReturnType<typeof speaking>>['session']) =>
  session.toolResponses.map((reply) => {
    const [answer] = reply.functionResponses;
    return [answer?.id, answer?.response.result];
  });

describe('voz-campos — the flow across frontend, token-issuer and Gemini Live', () => {
  it('carries the visitor audio to Gemini and plays the assistant audio while listening (step-1..3, INV-1)', async () => {
    const { world, session } = await speaking();
    world.audio.speak();
    session.speak(ASSISTANT_AUDIO);
    expect([session.audio.length, world.audio.played, world.page().includes('data-orb="listening"')]).toEqual([
      1,
      1,
      true,
    ]);
  });

  it('saves a valid value without a manual edit, trimmed, then answers ok to its call (step-3..5, INV-3, INV-11)', async () => {
    const { world, session } = await speaking();
    session.toolCall('call-company', 'company', `  ${BRIEF.company}  `);
    await settle();
    const { values, step } = world.controller.getState();
    expect([values.company, step, results(session)]).toEqual([BRIEF.company, 'contact', [['call-company', 'ok']]]);
  });

  it('asks before replacing a manual edit; on acceptance saves the voice value and answers ok (step-6..9, INV-4)', async () => {
    const { world, session } = await speaking();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-conflict', 'company', BRIEF.company);
    await settle();
    const asked = world.controller.getState();
    const shown = world.page();
    await world.visitor.decide('accept');
    expect([asked.values.company, asked.pendingConflict?.callId, shown]).toEqual([
      'Manual SA',
      'call-conflict',
      expect.stringContaining('data-choice="accept"'),
    ]);
    expect([world.controller.getState().values.company, results(session)]).toEqual([
      BRIEF.company,
      [['call-conflict', 'ok']],
    ]);
  });

  it('keeps the manual edit intact when the visitor rejects, answering rejected (step-10, step-11, INV-4)', async () => {
    const { world, session } = await speaking();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-conflict', 'company', BRIEF.company);
    await settle();
    await world.visitor.decide('keep');
    const { values, pendingConflict } = world.controller.getState();
    expect([values.company, pendingConflict, results(session)]).toEqual([
      'Manual SA',
      null,
      [['call-conflict', 'rejected']],
    ]);
  });

  it('refuses an unknown field or an invalid value without any change, answering error (step-12, step-13, INV-5)', async () => {
    const { world, session } = await speaking();
    const before = world.controller.getState().values;
    session.toolCall('call-unknown', 'apellido', 'López');
    session.toolCall('call-email', 'email', 'ana@example');
    session.toolCall('call-catalog', 'budget', '50k');
    await settle();
    expect([world.controller.getState().values, results(session)]).toEqual([
      before,
      [
        ['call-unknown', 'error'],
        ['call-email', 'error'],
        ['call-catalog', 'error'],
      ],
    ]);
  });

  it('saves a catalog code and shows its label, moving past its question (INV-14)', async () => {
    const world = openWorld(backends);
    await world.visitor.fillContact();
    await world.visitor.fillEmail();
    const session = await world.startVoice();
    session.toolCall('call-type', 'projectType', 'webapp');
    await settle();
    const { values, questionIndex } = world.controller.getState();
    expect([values.projectType, questionIndex, world.page().includes('Aplicación Web')]).toEqual(['webapp', 1, true]);
  });

  it('discards a call that arrives after the session closed: no change, no answer (step-14, late-call-discard, INV-6)', async () => {
    const { world, session } = await speaking();
    await world.visitor.pressMic();
    const closed = world.controller.getState();
    session.toolCall('call-late', 'company', BRIEF.company);
    await settle();
    expect([world.controller.getState(), session.toolResponses]).toEqual([closed, []]);
  });

  it('on a dropped channel, closes, releases the microphone and cancels the pending confirmation keeping the manual value (step-15, step-17, step-18, INV-8, INV-13)', async () => {
    const { world, session } = await speaking();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-conflict', 'company', BRIEF.company);
    await settle();
    session.drop();
    const state = await waitForState(world.controller, (next) => next.mode === 'capture');
    await world.visitor.decide('accept');
    expect([state.voiceError, state.pendingConflict, world.controller.getState().values.company]).toEqual([
      { cause: 'failure', code: 'channel_error' },
      null,
      'Manual SA',
    ]);
    expect([world.audio.tracks.every((track) => track.stopped), session.closed, session.toolResponses]).toEqual([
      true,
      true,
      [],
    ]);
  });

  it('uses voice again only after a new press, with a new credential (step-20, INV-9)', async () => {
    const { world, session } = await speaking();
    session.drop();
    await waitForState(world.controller, (state) => state.mode === 'capture');
    await settle();
    const before = world.live.connects.length;
    const next = await world.startVoice();
    expect([before, world.live.connects.length, next.apiKey !== session.apiKey]).toEqual([1, 2, true]);
  });
});

describe('voz-campos — observability', () => {
  /** @sdoc[REQ-0185] */
  it('emits tbo.voz_campos.start per call and tbo.voz_campos.end, or tbo.voz_campos.error in its place, with the call own correlation id (REQ-0185)', async () => {
    const { world, session } = await speaking();
    session.toolCall('call-ok', 'company', BRIEF.company);
    await world.visitor.type('phone', '55 0000 0000');
    session.toolCall('call-kept', 'phone', BRIEF.phone);
    await world.visitor.decide('keep');
    session.toolCall('call-invalid', 'email', 'ana@example');
    await world.visitor.type('name', 'Manual');
    session.toolCall('call-pending', 'name', BRIEF.name);
    await world.visitor.pressMic();
    const events = eventsOf(world.faro.events, 'voz_campos');
    const expected = [
      { event: 'tbo.voz_campos.start' },
      { event: 'tbo.voz_campos.end' },
      { event: 'tbo.voz_campos.start' },
      { event: 'tbo.voz_campos.end' },
      { event: 'tbo.voz_campos.start' },
      { event: 'tbo.voz_campos.error', outcome: 'invalid_value' },
      { event: 'tbo.voz_campos.start' },
      { event: 'tbo.voz_campos.error', outcome: 'cancelled' },
    ];
    const share = emittedShare(events, expected, 'REQ-0185');
    recordMeasurement('voz-campos', 'REQ-0185', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0185' })),
    );
    expect(new Set(events.map((event) => event.correlation_id)).size).toBe(4);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0104] */
  it('closes and keeps the manual route the same, without waiting, when Faro fails or never answers (REQ-0104)', async () => {
    const altered = await countAlterations(async (mode) => {
      const { world, session } = await speaking(mode);
      session.toolCall('call-ok', 'company', BRIEF.company);
      session.drop();
      await waitForState(world.controller, (state) => state.mode === 'capture');
      await settle();
      return observable(world, world.outside);
    });
    recordMeasurement('voz-campos', 'REQ-0104', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
