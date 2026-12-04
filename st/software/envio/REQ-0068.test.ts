/**
 * Software-level test of REQ-0068 (docs/requirements/envio.md): Cada intento resuelve una única alternativa de entrega.
 *
 * @sdoc[REQ-0068]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A 4xx of lead-submitter cannot be provoked through the real frontend, which validates with
 *   the same catalog before sending; the brief's email is made invalid in transit, as a client
 *   that skips the browser's validation would send it, and the real lead-submitter answers it
 *   (st/support/product.ts, openTampered).
 * - The real lead-submitter answers no 499; an attempt that gets one is the browser's network
 *   answering 499 for /api/lead (st/support/product.ts, openWith).
 * - The real lead-submitter answers 400 to an invalid brief, never 422; an attempt that gets a 422
 *   is the browser's network answering 422 with no body for /api/lead, as for the 499.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, openTampered, openWith, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0068 — each attempt resolves one single delivery alternative', () => {
  it('happy: on 202 it shows the acceptance only', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const outcomes = world.page().match(/data-outcome="(\w+)"/g);
    expect([outcomes, world.page().includes('ENVIAR SOLICITUD')]).toEqual([['data-outcome="accepted"'], false]);
  });

  it('error: on a 4xx it shows no acceptance for that attempt', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, leadCalls(world)[0]?.status, world.page().match(/data-outcome="(\w+)"/g)]).toEqual([
      'review',
      400,
      ['data-outcome="rejected"'],
    ]);
  });

  it('error: an attempt that gets 499 shows no acceptance', async () => {
    const world = await atReview(
      openWith(async (path, request, forward) =>
        path === '/api/lead' ? new Response(null, { status: 499 }) : forward(path, request),
      ),
    );
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, leadCalls(world)[0]?.status, world.page().includes('data-outcome="accepted"')]).toEqual([
      'review',
      499,
      false,
    ]);
  });

  it('error: an attempt that gets 422 shows no acceptance', async () => {
    const world = await atReview(
      openWith(async (path, request, forward) =>
        path === '/api/lead' ? new Response(null, { status: 422 }) : forward(path, request),
      ),
    );
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, leadCalls(world)[0]?.status, world.page().includes('data-outcome="accepted"')]).toEqual([
      'review',
      422,
      false,
    ]);
  });
});
