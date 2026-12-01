/**
 * Integration test of flow voz-cierre (docs/diagrams/voz-cierre.sequence.json,
 * voz-cierre.invariants.yaml).
 *
 * @flow[voz-cierre]
 *
 * Follows the flow's messages across the real components: the frontend, driven by the scripted
 * visitor and microphone, closes or loses the scripted Gemini Live session it opened through the real
 * token-issuer, recovers to the manual route, reports to the in-memory telemetry sink at Faro, and
 * on a new press asks the real token-issuer for a new credential.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - A concurrency or quota error of Gemini (step-6) reaches the browser as a GoAway or a dropped
 *   channel; the scripted session sends a GoAway.
 * - INV-5 (the Free Tier figure) and the remote quota's release are not observable here.
 * - REQ-0187 is measured over a close asked by the visitor and a close forced by a GoAway.
 * - REQ-0114 counts as REQ-0168 does in contacto, over a session lost to a GoAway.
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

/** A visitor with the contact data given and voice active. */
async function speaking(faroMode: SinkMode = 'available') {
  const world = openWorld(backends, { faroMode });
  await world.visitor.fillContact();
  const session = await world.startVoice();
  return { world, session };
}

type World = Awaited<ReturnType<typeof speaking>>['world'];

const released = (world: World) => [
  world.audio.tracks.every((track) => track.stopped),
  world.audio.contexts.every((context) => context.closed),
];

const recovered = (world: World) =>
  waitForState(world.controller, (state) => state.mode === 'capture' && state.voiceError !== null);

describe('voz-cierre — the flow across frontend, token-issuer and Gemini Live', () => {
  it('turning the microphone off closes the session, releases microphone and audio and keeps the data and manual typing (step-1..3, INV-1, INV-3)', async () => {
    const { world, session } = await speaking();
    session.speak(ASSISTANT_AUDIO);
    await world.visitor.pressMic();
    await world.visitor.type('message', 'escrito a mano');
    const { mode, voiceError, values } = world.controller.getState();
    expect([mode, voiceError, session.closed, released(world)]).toEqual(['capture', null, true, [true, true]]);
    expect([values.name, values.message, world.page().includes('data-orb="solving"')]).toEqual([
      BRIEF.name,
      'escrito a mano',
      true,
    ]);
  });

  it('closing cancels a pending confirmation, keeping the manual value; a late acceptance changes nothing (INV-2)', async () => {
    const { world, session } = await speaking();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-conflict', 'company', 'Voz SA');
    await settle();
    await world.visitor.pressMic();
    await world.visitor.decide('accept');
    const { values, pendingConflict } = world.controller.getState();
    expect([values.company, pendingConflict, session.toolResponses]).toEqual(['Manual SA', null, []]);
  });

  it('a GoAway closes with a recoverable error, releases everything and does not reconnect (step-6..8, INV-4)', async () => {
    const { world, session } = await speaking();
    session.goAway();
    const state = await recovered(world);
    await settle();
    expect([state.voiceError, state.values.name, session.closed, released(world)]).toEqual([
      { cause: 'go_away' },
      BRIEF.name,
      true,
      [true, true],
    ]);
    expect([world.live.connects.length, world.network.calls.length]).toEqual([1, 1]);
    expect(world.page()).toContain('data-voice-error="go_away"');
  });

  it('a credential failure on a new activation ends in the same recovery, with no session (step-5, step-8, INV-4, INV-10)', async () => {
    const { world } = await speaking();
    await world.visitor.pressMic();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    const state = await recovered(world);
    expect([state.voiceError, world.live.connects.length, released(world)]).toEqual([
      { cause: 'failure', code: 'provider_busy' },
      1,
      [true, true],
    ]);
  });

  it('discards late audio and calls after the close: nothing played, changed or answered (step-11, step-12, INV-7)', async () => {
    const { world, session } = await speaking();
    await world.visitor.pressMic();
    const closed = world.controller.getState();
    session.speak(ASSISTANT_AUDIO);
    session.toolCall('call-late', 'company', 'Voz SA');
    await settle();
    expect([world.audio.played, world.controller.getState(), session.toolResponses]).toEqual([0, closed, []]);
  });

  it('back from TU BRIEF to capture, the data stays and voice stays closed until a new press (step-13, step-14, INV-8)', async () => {
    const world = openWorld(backends);
    await world.visitor.captureAll();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    await world.visitor.type('message', 'corregido');
    await settle();
    const { mode, values } = world.controller.getState();
    expect([mode, values.email, values.message, world.network.calls.length, world.live.connects.length]).toEqual([
      'capture',
      BRIEF.email,
      'corregido',
      1,
      1,
    ]);
    expect(world.page()).toContain('data-orb="solving"');
  });

  it('a new press asks the microphone, then a new single-use credential, and opens a new session with it and the captured context (step-15..20, INV-9..11)', async () => {
    const { world, session } = await speaking();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    const [first, second] = world.outside.gemini.calls;
    expect(world.trace.slice(-4)).toEqual(['live:close', 'microphone:grant', 'POST /api/voice-token', 'live:connect']);
    expect([first?.body.uses, second?.body.uses, next.apiKey, next.apiKey !== session.apiKey]).toEqual([
      1,
      1,
      world.outside.gemini.issued[1],
      true,
    ]);
    expect(next.contexts[0]?.turns[0]?.parts[0]?.text).toContain(`name: ${BRIEF.name}`);
  });
});

describe('voz-cierre — observability', () => {
  /** @sdoc[REQ-0187] */
  it('emits tbo.voz_cierre.start and tbo.voz_cierre.end for a close asked for, tbo.voz_cierre.error in place of end for a GoAway (REQ-0187)', async () => {
    const { world } = await speaking();
    await world.visitor.pressMic();
    const session = await world.startVoice();
    session.goAway();
    await recovered(world);
    const events = eventsOf(world.faro.events, 'voz_cierre');
    const expected = [
      { event: 'tbo.voz_cierre.start' },
      { event: 'tbo.voz_cierre.end' },
      { event: 'tbo.voz_cierre.start' },
      { event: 'tbo.voz_cierre.error', outcome: 'go_away' },
    ];
    const share = emittedShare(events, expected, 'REQ-0187');
    recordMeasurement('voz-cierre', 'REQ-0187', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0187' })),
    );
    expect(new Set(events.map((event) => event.correlation_id)).size).toBe(2);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0114] */
  it('closes and keeps the manual route the same, without waiting, when Faro fails or never answers (REQ-0114)', async () => {
    const altered = await countAlterations(async (mode) => {
      const { world, session } = await speaking(mode);
      session.goAway();
      await recovered(world);
      await world.visitor.type('message', 'sigo a mano');
      return observable(world, world.outside);
    });
    recordMeasurement('voz-cierre', 'REQ-0114', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
