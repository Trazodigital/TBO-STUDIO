/**
 * End-to-end test of REQ-0024 (docs/requirements/sistema.md): La configuración conecta las dependencias sin añadir un intermediario comercial.
 *
 * @sdoc[REQ-0024]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The seven ports of the architecture are token-issuance-api, gemini-token-source,
 *   voice-session-channel, lead-submission-api, lead-destination, structured-log-sink and
 *   browser-telemetry-sink; each is seen connected when the outside actor behind it receives
 *   the product's call.
 * - A port left without its adapter is lead-destination with no LEAD_WEBHOOK_URL at cold start.
 *   "Reported as incomplete" is seen from outside: lead-submitter answers 503 delivery_unavailable
 *   and never calls the webhook (its one cold-start log line goes through pino straight to the
 *   process's standard output, which the world does not capture).
 */
import { describe, expect, it } from 'vitest';
import {
  atReview,
  BRIEF,
  leadCalls,
  open,
  openWorld,
  settle,
  settled,
  startBackends,
  tokenCalls,
  useProduct,
  WEBHOOK_ECHO_URL,
  WEBHOOK_URL,
  webhookPosts,
} from '../support/product';

useProduct();

describe('REQ-0024 — the configuration connects the dependencies without a commercial intermediary', () => {
  it('happy: with the integration configured, the seven ports are connected to their adapters', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    await world.visitor.pressMic();
    await atReview(world);
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const components = [...new Set(world.outside.lokiLines().map((line) => line.component))];
    expect([
      tokenCalls(world).length,
      world.outside.gemini.calls.length,
      session.toolResponses.length,
      leadCalls(world).length,
      webhookPosts(world).length,
      components,
      world.faro.events.length > 0,
    ]).toEqual([1, 1, 1, 1, 1, ['token-issuer', 'lead-submitter'], true]);
  });

  it('error: running a delivery, composition-root is not a network hop', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([
      world.network.calls.map((call) => call.path),
      world.outside.webhook.calls.map((call) => new URL(call.url).host),
      world.outside.unexpected,
    ]).toEqual([['/api/lead'], [new URL(WEBHOOK_URL).host, new URL(WEBHOOK_ECHO_URL).host], []]);
  });

  it('error: with a port left without its adapter, the configuration is reported as incomplete rather than running with six', async () => {
    const world = await atReview(openWorld(await startBackends({ LEAD_WEBHOOK_URL: undefined })));
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, leadCalls(world)[0]?.answer, world.outside.webhook.calls, state.mode]).toEqual(
      [503, { error: 'delivery_unavailable' }, [], 'review'],
    );
  });
});
