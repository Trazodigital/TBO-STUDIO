/**
 * Integration test of flow recorrido-general (docs/diagrams/recorrido-general.sequence.json,
 * recorrido-general.invariants.yaml).
 *
 * @flow[recorrido-general]
 *
 * Follows the macro flow end to end across the three real components: the frontend, driven by the
 * scripted visitor and microphone, gets a credential from the real token-issuer (fake Gemini token
 * source behind it), talks to the scripted Gemini Live session, and posts the brief to the real
 * lead-submitter, which delivers it to the fake lead webhook. Both functions log to the in-memory
 * Loki, the frontend to the in-memory telemetry sink at Faro (it/support/world.ts).
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - INV-1, INV-3, INV-5..7 and INV-9 send each detailed rule to its own flow; they are tested there
 *   and not repeated here. This file tests the convergence of both routes into one brief, the
 *   delivery outcome, and the journey's own events.
 * - REQ-0188 is measured over one journey that fails once (webhook 5xx) and is retried to 202.
 * - REQ-0190 counts as REQ-0168 does in contacto, over a whole journey to 202. Its 10 s bound under
 *   a failing sink is the client bound of REQ-0144, measured in it/frontend.component.test.ts; the
 *   telemetry has no hold on that timer.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BRIEF,
  GEMINI_API_KEY,
  WEBHOOK_SECRET,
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

type World = ReturnType<typeof openWorld>;

/**
 * The whole journey: contact and email by hand, projectType by voice, the rest by hand, review,
 * confirmation; resolves with the state once the attempt is resolved.
 */
async function journey(world: World) {
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  const session = await world.startVoice();
  session.toolCall('call-type', 'projectType', BRIEF.projectType);
  await settle();
  await world.visitor.answerQuestions();
  await world.visitor.type('message', BRIEF.message);
  await world.visitor.review();
  await world.visitor.submit();
  return { session, state: await waitForState(world.controller, (state) => state.mode !== 'submitting') };
}

describe('recorrido-general — the journey across the three components', () => {
  it('enters capture on DATOS DE CONTACTO with the voice panel at rest, no route to choose first (macro-1, macro-2, INV-11)', () => {
    const world = openWorld(backends);
    const page = world.page();
    expect([
      world.controller.getState().step,
      page.includes('data-orb="solving"'),
      page.includes('name="name"'),
    ]).toEqual(['contact', true, true]);
  });

  it('feeds one brief from both routes and delivers it through lead-submitter to the webhook on 202 (macro-3..18, INV-2, INV-8, INV-10, INV-12)', async () => {
    const world = openWorld(backends);
    const { session, state } = await journey(world);
    const delivered = JSON.parse(world.outside.webhook.calls[0]?.body ?? '{}') as Record<string, string>;
    expect([state.mode, state.values]).toEqual(['accepted', BRIEF]);
    expect(world.network.calls.map((call) => `${call.method} ${call.path} ${call.status}`)).toEqual([
      'POST /api/voice-token 200',
      'POST /api/lead 202',
    ]);
    expect([session.toolResponses[0]?.functionResponses[0]?.response.result, session.closed]).toEqual(['ok', true]);
    expect(delivered).toEqual({ ...BRIEF, phone: `'${BRIEF.phone}`, secret: WEBHOOK_SECRET });
  });

  it('keeps the brief and recovers on a delivery error, and a retry is accepted (macro-17, macro-18, INV-8)', async () => {
    const world = openWorld(backends);
    world.outside.webhook.script = 'server-error';
    const { state: failed } = await journey(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    const accepted = await waitForState(world.controller, (state) => state.mode !== 'submitting');
    expect([failed.mode, failed.lastOutcome, failed.values]).toEqual([
      'review',
      { kind: 'failed', status: 502 },
      BRIEF,
    ]);
    expect([accepted.mode, world.outside.webhook.calls.filter((call) => call.method === 'POST').length]).toEqual([
      'accepted',
      2,
    ]);
  });

  it('keeps the key on the server and every personal value, credential and key out of Faro and Loki (INV-4, INV-13)', async () => {
    const world = openWorld(backends);
    await journey(world);
    await world.outside.flushBackground();
    const browserSaw = JSON.stringify(world.network.calls);
    const telemetry = JSON.stringify([world.faro.events, world.outside.lokiLines(), world.outside.stdout]);
    const secrets = [...Object.values(BRIEF), GEMINI_API_KEY, WEBHOOK_SECRET, ...world.outside.gemini.issued];
    expect(browserSaw.includes(GEMINI_API_KEY)).toBe(false);
    expect(secrets.filter((secret) => telemetry.includes(secret))).toEqual([]);
    expect(world.outside.lokiLines().map((line) => line.component)).toEqual([
      'token-issuer',
      'token-issuer',
      'lead-submitter',
      'lead-submitter',
    ]);
  });
});

describe('recorrido-general — observability', () => {
  /** @sdoc[REQ-0188] */
  it('emits tbo.recorrido_general.start, tbo.recorrido_general.error in place of tbo.recorrido_general.end, then start and end, never a copy of a subflow event (REQ-0188)', async () => {
    const world = openWorld(backends);
    world.outside.webhook.script = 'server-error';
    await journey(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    await waitForState(world.controller, (state) => state.mode === 'accepted');
    const events = eventsOf(world.faro.events, 'recorrido_general');
    const expected = [
      { event: 'tbo.recorrido_general.start' },
      { event: 'tbo.recorrido_general.error', outcome: 'failed' },
      { event: 'tbo.recorrido_general.start' },
      { event: 'tbo.recorrido_general.end' },
    ];
    const share = emittedShare(events, expected, 'REQ-0188');
    recordMeasurement('recorrido-general', 'REQ-0188', share, '%');
    expect(events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0188' })),
    );
    const subflows = world.faro.events.filter((event) => !event.event.startsWith('tbo.recorrido_general.'));
    const journeyIds = new Set(events.map((event) => event.correlation_id));
    expect([journeyIds.size, subflows.filter((event) => journeyIds.has(event.correlation_id)).length]).toEqual([2, 0]);
    expect(eventsOf(world.faro.events, 'envio').map((event) => event.event)).toEqual([
      'tbo.envio.start',
      'tbo.envio.error',
      'tbo.envio.start',
      'tbo.envio.end',
    ]);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0190] */
  it('reaches the same outcome, without waiting, when Faro fails or never answers (REQ-0190)', async () => {
    const altered = await countAlterations(async (mode: SinkMode) => {
      const world = openWorld(backends, { faroMode: mode });
      await journey(world);
      return observable(world, world.outside);
    });
    recordMeasurement('recorrido-general', 'REQ-0190', altered, 'alteraciones');
    expect(altered).toBe(0);
  });
});
