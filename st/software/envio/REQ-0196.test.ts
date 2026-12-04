/**
 * Software-level test of REQ-0196 (docs/requirements/envio.md): La entrega usa el destino externo configurado.
 *
 * @sdoc[REQ-0196]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import {
  atReview,
  BRIEF,
  leadCalls,
  settled,
  useProduct,
  WEBHOOK_SECRET,
  WEBHOOK_URL,
  webhookPosts,
} from '../../support/product';

useProduct();

describe('REQ-0196 — the delivery uses the configured outside destination', () => {
  it('happy: a validated request the webhook accepts is routed to the commercial destination', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const delivered = JSON.parse(webhookPosts(world)[0]?.body ?? '{}') as Record<string, string>;
    expect([webhookPosts(world)[0]?.url, delivered.secret, delivered.email, delivered.message]).toEqual([
      WEBHOOK_URL,
      WEBHOOK_SECRET,
      BRIEF.email,
      BRIEF.message,
    ]);
  });

  it('error: with no confirmation of the final storage, the answer does not claim it', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const [call] = leadCalls(world);
    expect([call?.status, call?.answer]).toEqual([202, { status: 'accepted' }]);
  });
});
