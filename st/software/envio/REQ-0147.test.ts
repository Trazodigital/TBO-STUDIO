/**
 * Software-level test of REQ-0147 (docs/requirements/envio.md): La _solicitud_ aceptada se encamina al receptor comercial configurado.
 *
 * @sdoc[REQ-0147]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BACKEND_ENV, leadCalls, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0147 — the accepted request is routed to the configured commercial receiver', () => {
  it('happy: when the integration confirms receipt, the configured commercial destination is used', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([webhookPosts(world).map((call) => call.url), world.outside.unexpected]).toEqual([
      [BACKEND_ENV.LEAD_WEBHOOK_URL],
      [],
    ]);
  });

  it('error: when there is only a technical log, it is not taken as a commercial record', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    await world.outside.flushBackground();
    expect([world.outside.lokiLines().length > 0, state.mode, leadCalls(world)[0]?.status]).toEqual([
      true,
      'review',
      502,
    ]);
  });
});
