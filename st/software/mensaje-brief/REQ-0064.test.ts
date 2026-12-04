/**
 * Software-level test of REQ-0064 (docs/requirements/mensaje-brief.md): Enviar desde _revisión_ enlaza un único intento de entrega.
 *
 * @sdoc[REQ-0064]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, atReview, leadCalls, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0064 — sending from the review starts one delivery attempt', () => {
  it('happy: with the brief shown and voice closed, ENVIAR SOLICITUD enters envio once', async () => {
    const world = await atReview();
    const offered = world.page().includes('ENVIAR SOLICITUD');
    await world.visitor.submit();
    await settled(world);
    expect([offered, leadCalls(world).length, webhookPosts(world).length, world.controller.getState().attempt]).toEqual(
      [true, 1, 1, 1],
    );
  });

  it('edge: while the capture is still active, no final send is possible from that step', async () => {
    const world = await atMessage();
    await world.visitor.submit();
    expect([world.controller.getState().mode, world.page().includes('ENVIAR SOLICITUD'), world.network.calls]).toEqual([
      'capture',
      false,
      [],
    ]);
  });
});
