/**
 * Software-level test of REQ-0073 (docs/requirements/envio.md): El timeout local no acredita ausencia de entrega remota.
 *
 * @sdoc[REQ-0073]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the client's own bound (10 s, REQ-0144)
 *   ends the wait. These tests wait for that bound in real time.
 * - A lead-submitter that goes on processing after the client gave up is the request handed on
 *   to the real lead-submitter while its answer to the browser is lost (openSilentLead with
 *   processing).
 * - What the visitor is told after the local wait ends is read on the page: the result of the
 *   attempt must not state that the request was cancelled or not received; the wording itself
 *   stays open (frontend design D17).
 * - "Just before 10 s" is a reply the browser's network holds until 9000 ms after the
 *   confirmation, 500 ms inside the client's own 9.5 s bound (frontend design, lead-client), in
 *   real time: fake timers do not reach the bound's AbortSignal.timeout.
 */
import { describe, expect, it } from 'vitest';
import { atReview, openSilentLead, openWith, pause, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0073 — the local timeout does not prove the remote delivery absent', () => {
  it(
    'happy: when the local wait of an attempt that reaches 10 s ends, the remote processing is not declared cancelled',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ processing: true }));
      await world.visitor.submit();
      const state = await settled(world, 12000);
      const result = world.page().match(/data-outcome="timeout"[^>]*>([^<]*)</)?.[1] ?? '';
      expect([state.lastOutcome, webhookPosts(world).length]).toEqual([{ kind: 'timeout' }, 1]);
      expect([result !== '', /cancel|no (se )?(recibi|envi|lleg)/i.test(result)]).toEqual([true, false]);
    },
  );

  it(
    'error: a retry after it does not guarantee end-to-end deduplication: both attempts reach the destination',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ processing: true, answered: 0 }));
      await world.visitor.submit();
      await settled(world, 12000);
      await world.visitor.submit();
      await settled(world, 12000);
      await world.outside.flushBackground();
      expect([
        world.controller.getState().attempt,
        webhookPosts(world).map((call) => call.body === webhookPosts(world)[0]?.body),
      ]).toEqual([2, [true, true]]);
    },
  );

  it('happy: a reply arriving just before 10 s is handled as a reply, not a timeout', { timeout: 30000 }, async () => {
    let confirmedAt = 0;
    const world = await atReview(
      openWith(async (path, request, forward) => {
        if (path !== '/api/lead') return forward(path, request);
        const answer = await forward(path, request);
        await pause(Math.max(0, 9000 - (performance.now() - confirmedAt)));
        return answer;
      }),
    );
    confirmedAt = performance.now();
    await world.visitor.submit();
    const state = await settled(world, 12000);
    const waited = performance.now() - confirmedAt;
    expect([state.lastOutcome, webhookPosts(world).length, waited > 8900, waited < 9500]).toEqual([
      { kind: 'accepted' },
      1,
      true,
      true,
    ]);
  });
});
