/**
 * Integration test of flow voz-inicio (docs/diagrams/voz-inicio.sequence.json,
 * voz-inicio.invariants.yaml).
 *
 * @flow[voz-inicio]
 *
 * Follows the flow's messages across the real components: the frontend, driven by the scripted
 * visitor and microphone, asks the real token-issuer over `token-request`; token-issuer asks the fake
 * Gemini token source and logs to the in-memory Loki; the frontend opens the scripted Gemini Live
 * session with the credential it got and reports to the in-memory telemetry sink at Faro.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - A credential error is produced where it happens: the fake Gemini token source answers 429, so
 *   token-issuer answers 503 provider_busy; a WSS failure is the scripted session refusing the
 *   handshake.
 * - REQ-0183 is measured over a failed activation (credential error) and an accepted one, counting
 *   the events of both components that name REQ-0183: the frontend's at Faro, token-issuer's at Loki.
 *   REQ-0087 (token-issuer's logging never blocks) is measured in it/token-issuer.component.test.ts.
 * - REQ-0093 counts as REQ-0168 does in contacto, over a failed start.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BRIEF,
  GEMINI_API_KEY,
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

/** A visitor on the contact step with the contact data given. */
async function inCapture(faroMode: SinkMode = 'available') {
  const world = openWorld(backends, { faroMode });
  await world.visitor.fillContact();
  return world;
}

type World = Awaited<ReturnType<typeof inCapture>>;

const failedStart = (world: World) =>
  waitForState(world.controller, (state) => state.mode === 'capture' && state.voiceError !== null);

const allStopped = (world: World) => world.audio.tracks.every((track) => track.stopped);

describe('voz-inicio — the flow across frontend, token-issuer and Gemini', () => {
  it('locks the start on the first press and asks the microphone before anything else (step-1..3, INV-1)', async () => {
    const world = await inCapture();
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect(world.trace).toEqual(['microphone:grant', 'POST /api/voice-token', 'live:connect']);
  });

  it('gets one single-use credential through token-issuer, the key staying on the server (step-5..9, INV-3)', async () => {
    const world = await inCapture();
    await world.startVoice();
    const [call] = world.outside.gemini.calls;
    const answer = world.network.calls[0];
    expect([world.outside.gemini.calls.length, call?.apiKey, call?.body.uses]).toEqual([1, GEMINI_API_KEY, 1]);
    expect(typeof call?.body.newSessionExpireTime).toBe('string');
    expect([answer?.status, answer?.answer]).toEqual([200, { token: world.outside.gemini.issued[0] }]);
    expect(JSON.stringify(world.network.calls)).not.toContain(GEMINI_API_KEY);
  });

  it('opens one direct session with that credential, sends the captured fields and listens (step-10..13, INV-6, INV-7)', async () => {
    const world = await inCapture();
    const session = await world.startVoice();
    const context = session.contexts[0]?.turns[0]?.parts[0]?.text ?? '';
    expect([world.live.connects, session.model]).toEqual([
      [{ apiKey: world.outside.gemini.issued[0], apiVersion: 'v1beta' }],
      'gemini-3.8-live',
    ]);
    expect([context.includes(`name: ${BRIEF.name}`), world.page().includes('data-orb="listening"')]).toEqual([
      true,
      true,
    ]);
  });

  it('without microphone permission, calls neither token-issuer nor Gemini and keeps the form (step-4, INV-2, INV-12)', async () => {
    const world = await inCapture();
    world.audio.permission = 'deny';
    await world.visitor.pressMic();
    const state = await failedStart(world);
    expect([state.voiceError, state.values.name, world.network.calls, world.outside.gemini.calls]).toEqual([
      { cause: 'failure', code: 'mic_denied' },
      BRIEF.name,
      [],
      [],
    ]);
    expect(world.page()).toContain('data-orb="solving"');
  });

  it('on a credential error, releases the microphone, opens no session and does not retry (step-14, step-16, step-17, INV-9)', async () => {
    const world = await inCapture();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    const state = await failedStart(world);
    await settle();
    expect([state.voiceError, state.values.name, allStopped(world)]).toEqual([
      { cause: 'failure', code: 'provider_busy' },
      BRIEF.name,
      true,
    ]);
    expect([world.network.calls.length, world.outside.gemini.calls.length, world.live.connects.length]).toEqual([
      1, 1, 0,
    ]);
    expect(world.page()).toContain('data-orb="solving"');
  });

  it('on a failed handshake, releases the microphone and neither reconnects nor reuses the credential (step-15..17, INV-6, INV-9)', async () => {
    const world = await inCapture();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    const state = await failedStart(world);
    await settle();
    expect([state.voiceError, allStopped(world), world.live.connects.length, world.network.calls.length]).toEqual([
      { cause: 'failure', code: 'connect_failed' },
      true,
      1,
      1,
    ]);
  });
});

describe('voz-inicio — observability', () => {
  /** @sdoc[REQ-0183] */
  it('emits tbo.voz_inicio.start, tbo.voz_inicio.error in place of tbo.voz_inicio.end, then start and end, at Faro and at Loki (REQ-0183)', async () => {
    const world = await inCapture();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await failedStart(world);
    world.outside.gemini.script = 'issue';
    await world.startVoice();
    await world.outside.flushBackground();
    const expected = [
      { event: 'tbo.voz_inicio.start' },
      { event: 'tbo.voz_inicio.error', outcome: 'provider_busy' },
      { event: 'tbo.voz_inicio.start' },
      { event: 'tbo.voz_inicio.end' },
    ];
    const browserEvents = eventsOf(world.faro.events, 'voz_inicio');
    const serverLines = world.outside.lokiLines().filter((line) => line.component === 'token-issuer');
    const serverExpected = expected.map(({ event }) => ({ event }));
    const share =
      (emittedShare(browserEvents, expected, 'REQ-0183') + emittedShare(serverLines, serverExpected, 'REQ-0183')) / 2;
    recordMeasurement('voz-inicio', 'REQ-0183', share, '%');
    expect(browserEvents.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0183' })),
    );
    const answered = world.network.calls.map((call) => call.correlationId);
    expect(serverLines.map(({ event, requirement, correlation_id }) => [event, requirement, correlation_id])).toEqual([
      ['tbo.voz_inicio.start', 'REQ-0183', answered[0]],
      ['tbo.voz_inicio.error', 'REQ-0183', answered[0]],
      ['tbo.voz_inicio.start', 'REQ-0183', answered[1]],
      ['tbo.voz_inicio.end', 'REQ-0183', answered[1]],
    ]);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0093] */
  it('releases the resources and keeps the form the same, without waiting, when Faro fails or never answers (REQ-0093)', async () => {
    const altered = await countAlterations(async (mode) => {
      const world = await inCapture(mode);
      world.outside.gemini.script = 'busy';
      await world.visitor.pressMic();
      await failedStart(world);
      await settle();
      return observable(world, world.outside);
    });
    recordMeasurement('voz-inicio', 'REQ-0093', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
