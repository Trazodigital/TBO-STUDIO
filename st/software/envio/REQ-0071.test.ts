/**
 * Software-level test of REQ-0071 (docs/requirements/envio.md): El servidor registra únicamente fallos que pudo observar.
 *
 * @sdoc[REQ-0071]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0071 — the server logs only failures it could observe', () => {
  it('happy: when the backend receives the attempt and finds a failure, it logs a technical failure', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const error = world.outside.lokiLines().find((line) => line.event === 'tbo.envio.error');
    expect([error?.component, error?.outcome, error?.correlation_id]).toEqual([
      'lead-submitter',
      'delivery_failed',
      leadCalls(world)[0]?.correlationId,
    ]);
  });

  it('error: when the network fails before the POST is received, no backend reception is invented', async () => {
    const world = await atReview();
    world.network.offline = true;
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const logged = [...world.outside.lokiLines(), ...world.outside.stdout].filter((line) =>
      line.event.startsWith('tbo.envio.'),
    );
    expect([world.controller.getState().lastOutcome, logged, webhookPosts(world)]).toEqual([
      { kind: 'network' },
      [],
      [],
    ]);
  });
});
