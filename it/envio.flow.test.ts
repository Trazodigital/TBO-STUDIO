/**
 * Integration test of flow envio (docs/diagrams/envio.sequence.json, envio.invariants.yaml).
 *
 * @flow[envio]
 *
 * Follows the flow's messages across the real components: the frontend, driven by the scripted
 * visitor, posts the reviewed brief over `lead-request` to the real lead-submitter, which delivers
 * it to the fake lead webhook; lead-submitter logs to the in-memory Loki, the frontend to the
 * in-memory telemetry sink at Faro (it/support/world.ts).
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - Branch A (an invalid payload, 4xx without the webhook) cannot happen through the real frontend,
 *   which validates with the same field-catalog before it sends. Its two halves are shown by the
 *   component tests: the server's in it/lead-submitter.component.test.ts, the browser's in
 *   it/frontend.component.test.ts; they are not repeated here.
 * - Branch B's network failure is the browser's network down: the request never reaches
 *   lead-submitter (INV-5). The 10 s client bound (REQ-0144) and the 8 s upstream bound (REQ-0079)
 *   are measured in the component tests, where a party can stay silent.
 * - REQ-0180 is measured over a failed attempt (webhook 5xx) and its accepted retry, counting the
 *   events of both components: the frontend's at Faro and lead-submitter's at Loki.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BRIEF,
  WEBHOOK_SECRET,
  WEBHOOK_URL,
  emittedShare,
  eventsOf,
  installOutside,
  openBrowser,
  openWorld,
  recordMeasurement,
  serveBackends,
  startBackends,
  tearDown,
  waitForState,
  type Backends,
} from './support/world';

let backends: Backends;

beforeAll(async () => {
  backends = await startBackends();
});

afterEach(tearDown);

/** A visitor with TU BRIEF on screen, about to confirm. */
async function atReview() {
  const world = openWorld(backends);
  await world.visitor.captureAll();
  await world.visitor.review();
  return world;
}

type World = Awaited<ReturnType<typeof atReview>>;

const leadCalls = (world: World) => world.network.calls.filter((call) => call.path === '/api/lead');

const settled = (world: World) => waitForState(world.controller, (state) => state.mode !== 'submitting');

describe('envio — the flow across frontend, lead-submitter and the webhook', () => {
  it('is pending before the POST leaves, and a second press sends nothing more (step-1..3, INV-1)', async () => {
    const outside = installOutside();
    const modesAtArrival: string[] = [];
    const serve = serveBackends(backends);
    const browser = openBrowser((path, request) => {
      modesAtArrival.push(browser.controller.getState().mode);
      return serve(path, request);
    });
    await browser.visitor.captureAll();
    await browser.visitor.review();
    await browser.visitor.submit();
    await browser.visitor.submit();
    await waitForState(browser.controller, (state) => state.mode === 'accepted');
    expect([modesAtArrival, outside.webhook.calls.filter((call) => call.method === 'POST').length]).toEqual([
      ['submitting'],
      1,
    ]);
  });

  it('delivers the brief through lead-submitter to the webhook and shows a final acceptance on 202 (step-14..19, INV-8, INV-9)', async () => {
    const world = await atReview();
    await world.visitor.submit();
    const state = await settled(world);
    await world.visitor.submit();
    const delivered = JSON.parse(world.outside.webhook.calls[0]?.body ?? '{}') as Record<string, string>;
    expect([state.mode, state.pendingAttempt, leadCalls(world).length, world.outside.webhook.calls[0]?.url]).toEqual([
      'accepted',
      null,
      1,
      WEBHOOK_URL,
    ]);
    expect(delivered).toEqual({ ...BRIEF, phone: `'${BRIEF.phone}`, secret: WEBHOOK_SECRET });
    expect(world.page()).toContain('data-outcome="accepted"');
  });

  it('keeps the brief and releases pending on a webhook 5xx; the direct retry is a new attempt (step-8..13, INV-4, INV-6, INV-11, INV-16)', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const failed = await settled(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    const accepted = await settled(world);
    expect([failed.mode, failed.lastOutcome, failed.values, failed.pendingAttempt]).toEqual([
      'review',
      { kind: 'failed', status: 502 },
      BRIEF,
      null,
    ]);
    expect([accepted.mode, accepted.attempt, leadCalls(world).map((call) => call.status)]).toEqual([
      'accepted',
      2,
      [502, 202],
    ]);
  });

  it('reports a network failure from the browser to Faro and invents no Loki event (client-failure-telemetry, INV-5, INV-15)', async () => {
    const world = await atReview();
    world.network.offline = true;
    await world.visitor.submit();
    const state = await settled(world);
    await world.outside.flushBackground();
    const error = eventsOf(world.faro.events, 'envio').at(-1);
    expect([state.mode, state.lastOutcome, state.values]).toEqual(['review', { kind: 'network' }, BRIEF]);
    expect([error?.event, error?.outcome, world.outside.lokiLines()]).toEqual(['tbo.envio.error', 'network', []]);
  });

  it('logs success and failure to Loki without any value of the brief (step-10, step-17, INV-10)', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const logged = JSON.stringify([world.outside.lokiLines(), world.outside.stdout]);
    expect(world.outside.lokiLines()).toHaveLength(4);
    expect(Object.values(BRIEF).filter((value) => logged.includes(value))).toEqual([]);
  });
});

describe('envio — observability', () => {
  /** @sdoc[REQ-0180] */
  it('emits tbo.envio.start, tbo.envio.error in place of tbo.envio.end, then start and end, at Faro and at Loki (REQ-0180)', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const expected = [
      { event: 'tbo.envio.start' },
      { event: 'tbo.envio.error', outcome: 'failed' },
      { event: 'tbo.envio.start' },
      { event: 'tbo.envio.end' },
    ];
    const browserEvents = eventsOf(world.faro.events, 'envio');
    const serverLines = world.outside.lokiLines().filter((line) => line.component === 'lead-submitter');
    const serverExpected = expected.map(({ event }) => ({ event }));
    const share =
      (emittedShare(browserEvents, expected, 'REQ-0180') + emittedShare(serverLines, serverExpected, 'REQ-0180')) / 2;
    recordMeasurement('envio', 'REQ-0180', share, '%');
    expect(browserEvents.map(({ event, requirement, outcome }) => ({ event, requirement, outcome }))).toEqual(
      expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0180' })),
    );
    const answered = leadCalls(world).map((call) => call.correlationId);
    expect(serverLines.map(({ event, requirement, correlation_id }) => [event, requirement, correlation_id])).toEqual([
      ['tbo.envio.start', 'REQ-0180', answered[0]],
      ['tbo.envio.error', 'REQ-0180', answered[0]],
      ['tbo.envio.start', 'REQ-0180', answered[1]],
      ['tbo.envio.end', 'REQ-0180', answered[1]],
    ]);
    expect(share).toBe(100);
  });
});
