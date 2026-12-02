/**
 * Software-level test of REQ-0067 (docs/requirements/envio.md): El _envío pendiente_ bloquea nuevas confirmaciones.
 *
 * @sdoc[REQ-0067]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, openWith, settled, useProduct, webhookPosts, type World } from '../../support/product';

useProduct();

describe('REQ-0067 — the pending submission blocks further confirmations', () => {
  it('happy: confirming the reviewed brief, voice closed, sets pending before the POST', async () => {
    const modes: string[] = [];
    const world: World = openWith((path, request, forward) => {
      modes.push(world.controller.getState().mode);
      return forward(path, request);
    });
    await atReview(world);
    await world.visitor.submit();
    await settled(world);
    expect([modes, world.live.connects]).toEqual([['submitting'], []]);
  });

  it('error: pressing again while pending generates no other POST', async () => {
    const world = await atReview();
    await world.visitor.submit();
    const pending = world.controller.getState().pendingAttempt;
    await world.visitor.submit();
    await world.visitor.submit();
    await settled(world);
    expect([pending, leadCalls(world).length, webhookPosts(world).length]).toEqual([1, 1, 1]);
  });
});
