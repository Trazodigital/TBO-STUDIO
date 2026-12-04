/**
 * Software-level test of REQ-0130 (docs/requirements/recorrido-general.md): El POST integrado termina en lead-submitter.
 *
 * @sdoc[REQ-0130]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, openWith, settled, useProduct, webhookPosts, type World } from '../../support/product';

useProduct();

describe('REQ-0130 — the integrated POST ends at lead-submitter', () => {
  it('happy: confirming the reviewed brief sets pending and sends it to the own backend', async () => {
    const modes: string[] = [];
    const world: World = openWith((path, request, forward) => {
      modes.push(`${world.controller.getState().mode} ${path}`);
      return forward(path, request);
    });
    await atReview(world);
    await world.visitor.submit();
    await settled(world);
    expect([modes, leadCalls(world)[0]?.status]).toEqual([['submitting /api/lead'], 202]);
  });

  it('error: pressing again during pending does not send to the webhook directly', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await world.visitor.submit();
    await settled(world);
    expect([world.network.calls.map((call) => call.path), webhookPosts(world).length]).toEqual([['/api/lead'], 1]);
  });
});
