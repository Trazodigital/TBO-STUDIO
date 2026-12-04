/**
 * Software-level test of REQ-0143 (docs/requirements/envio.md): El _visitante_ puede reintentar el _brief_ tras fallo técnico.
 *
 * @sdoc[REQ-0143]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "A long wait" is 60 s after the failed attempt: the first 9.6 s in real time, past the client's
 *   9.5 s bound of that attempt (an AbortSignal.timeout, which fake timers do not reach), the rest
 *   on fake timers (st/support/product.ts, fastForward), which drive every other timer and clock
 *   of the page.
 */
import { describe, expect, it } from 'vitest';
import { atReview, fastForward, leadCalls, pause, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0143 — the visitor can retry the brief after a technical failure', () => {
  it('happy: with the brief kept, confirming the retry starts a new attempt', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.attempt, state.mode, leadCalls(world).map((call) => call.status)]).toEqual([
      2,
      'accepted',
      [502, 202],
    ]);
  });

  it('error: without pressing send again, there is no automatic retry', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    await pause(1000);
    expect([world.controller.getState().attempt, leadCalls(world).length, webhookPosts(world).length]).toEqual([
      1, 1, 1,
    ]);
  });

  it(
    'error: without pressing send again, no retry happens, even after a long wait (60 s)',
    { timeout: 30000 },
    async () => {
      const world = await atReview();
      world.outside.webhook.script = 'server-error';
      await world.visitor.submit();
      await settled(world);
      await pause(9600);
      await fastForward(60_000 - 9600);
      expect([
        world.controller.getState().attempt,
        world.controller.getState().mode,
        leadCalls(world).length,
        webhookPosts(world).length,
      ]).toEqual([1, 'review', 1, 1]);
    },
  );
});
