/**
 * Integration test of flow mensaje-brief (docs/diagrams/mensaje-brief.sequence.json,
 * mensaje-brief.invariants.yaml).
 *
 * @flow[mensaje-brief]
 *
 * Follows the flow's messages across the real components: the frontend, driven by the scripted
 * visitor, closing the scripted Gemini Live session it opened through the real token-issuer, and
 * handing the confirmed brief to the real lead-submitter; the in-memory telemetry sink at Faro.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - The textarea's Enter (INV-1) is a line break the screen does not handle; it reaches the journey
 *   only as the message's text, so a message with a line break stands for it.
 * - REQ-0175 is measured over this file's attempts: a review shown, a review refused after a
 *   correction emptied the name, and the review shown again.
 * - REQ-0177 counts as REQ-0168 does in contacto.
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
  waitForState,
  type Backends,
  type SinkMode,
} from './support/world';

let backends: Backends;

beforeAll(async () => {
  backends = await startBackends();
});

afterEach(tearDown);

/** A visitor with the eight fields captured and the message typed, on ¿Algo más que quieras contarnos?. */
async function atMessage(faroMode: SinkMode = 'available', brief = BRIEF) {
  const world = openWorld(backends, { faroMode });
  await world.visitor.captureAll(brief);
  return world;
}

const credentialRequests = (world: Awaited<ReturnType<typeof atMessage>>) =>
  world.network.calls.filter((call) => call.path === '/api/voice-token').length;

describe('mensaje-brief — the flow across the components', () => {
  it('stores the trimmed message and shows TU BRIEF, empty optionals as Sin especificar (step-1, step-2, step-4, INV-1, INV-3)', async () => {
    const world = await atMessage('available', { ...BRIEF, company: '', budget: '', message: '  Hola,\nequipo  ' });
    await world.visitor.review();
    const { mode, values } = world.controller.getState();
    const page = world.page();
    expect([mode, values.message, values.company]).toEqual(['review', 'Hola,\nequipo', '']);
    expect([page.includes('Sin especificar'), page.includes('Landing Page'), page.includes('1 – 3 meses')]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('closes the voice session and releases the microphone before TU BRIEF; a late call changes nothing (step-3, step-4, INV-2, INV-10)', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    await world.visitor.review();
    const shown = world.controller.getState();
    session.toolCall('call-late', 'message', 'otro mensaje');
    await settle();
    expect([shown.mode, session.closed, world.audio.tracks.every((track) => track.stopped)]).toEqual([
      'review',
      true,
      true,
    ]);
    expect([world.controller.getState(), session.toolResponses]).toEqual([shown, []]);
  });

  it('goes back to capture keeping the nine fields, without restarting voice (step-5, step-6, INV-4, INV-9)', async () => {
    const world = await atMessage();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    const { mode, step, values } = world.controller.getState();
    expect([mode, step, values, credentialRequests(world), world.live.connects.length]).toEqual([
      'capture',
      'correction',
      BRIEF,
      1,
      1,
    ]);
  });

  it('refuses the new review with Requerido when the name was emptied, keeping the rest, until it is fixed (step-7..9, step-11, INV-5..7)', async () => {
    const world = await atMessage();
    await world.visitor.review();
    await world.visitor.correct();
    await world.visitor.type('name', '   ');
    await world.visitor.review();
    const refused = world.controller.getState();
    await world.visitor.type('name', ` ${BRIEF.name} `);
    await world.visitor.review();
    const shown = world.controller.getState();
    expect([refused.mode, refused.step, refused.errors, refused.values.email]).toEqual([
      'capture',
      'correction',
      { name: 'required' },
      BRIEF.email,
    ]);
    expect([shown.mode, shown.values]).toEqual(['review', BRIEF]);
  });

  it('closes a voice session reactivated during the correction before the updated brief (step-10, step-11, INV-7)', async () => {
    const world = await atMessage();
    await world.visitor.review();
    await world.visitor.correct();
    const session = await world.startVoice();
    await world.visitor.review();
    expect([world.controller.getState().mode, session.closed, world.audio.tracks.every((t) => t.stopped)]).toEqual([
      'review',
      true,
      true,
    ]);
  });

  it('sends the request only from TU BRIEF, once, into envio (step-12, INV-8)', async () => {
    const world = await atMessage();
    await world.visitor.submit();
    const fromCapture = world.network.calls.length;
    await world.visitor.review();
    await world.visitor.submit();
    await waitForState(world.controller, (state) => state.mode === 'accepted');
    expect([fromCapture, world.network.calls.map((call) => `${call.method} ${call.path} ${call.status}`)]).toEqual([
      0,
      ['POST /api/lead 202'],
    ]);
  });
});

describe('mensaje-brief — observability', () => {
  /** @sdoc[REQ-0175] */
  it('emits tbo.mensaje_brief.start and .end per review shown, .error in place of .end per review refused (REQ-0175)', async () => {
    const world = await atMessage();
    await world.visitor.review();
    await world.visitor.correct();
    await world.visitor.type('name', '');
    await world.visitor.review();
    await world.visitor.type('name', BRIEF.name);
    await world.visitor.review();
    const events = eventsOf(world.faro.events, 'mensaje_brief');
    const expected = [
      { event: 'tbo.mensaje_brief.start' },
      { event: 'tbo.mensaje_brief.end' },
      { event: 'tbo.mensaje_brief.start' },
      { event: 'tbo.mensaje_brief.error', outcome: 'required' },
      { event: 'tbo.mensaje_brief.start' },
      { event: 'tbo.mensaje_brief.end' },
    ];
    const share = emittedShare(events, expected, 'REQ-0175');
    recordMeasurement('mensaje-brief', 'REQ-0175', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0175' })),
    );
    expect(new Set(events.map((event) => event.correlation_id)).size).toBe(3);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0177] */
  it('keeps the same result, without waiting, when Faro fails or never answers (REQ-0177)', async () => {
    const altered = await countAlterations(async (mode) => {
      const world = await atMessage(mode);
      await world.startVoice();
      await world.visitor.review();
      await world.visitor.correct();
      await world.visitor.type('name', '');
      await world.visitor.review();
      return observable(world, world.outside);
    });
    recordMeasurement('mensaje-brief', 'REQ-0177', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
