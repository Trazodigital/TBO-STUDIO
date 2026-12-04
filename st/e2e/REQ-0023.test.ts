/**
 * End-to-end test of REQ-0023 (docs/requirements/sistema.md): La interfaz conserva el _brief_ cuando el envío falla.
 *
 * @sdoc[REQ-0023]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A POST that never reaches the server, or an answer that never comes back, is the browser's
 *   network holding or refusing the request (st/support/product.ts, openSilentLead; the
 *   network offline); the client's own bound runs in real time.
 * - What the visitor is told after the local wait ends must not state that the server did not
 *   receive the request; the wording itself stays open (frontend design D17).
 * - "Just under 10 s" is a reply the browser's network holds until 9000 ms after the confirmation,
 *   500 ms inside the client's own 9.5 s bound (frontend design, lead-client), in real time: fake
 *   timers do not reach the bound's AbortSignal.timeout.
 * - "A response arriving at 10.1 s" is the request handed on to the real lead-submitter, whose
 *   answer the browser's network holds until 10100 ms after the confirmation, after the client's
 *   9.5 s bound fired; no new attempt is confirmed. The page is read once that answer has arrived.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, leadCalls, openSilentLead, openWith, pause, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0023 — the interface keeps the brief when the send fails', () => {
  it('happy: when the attempt fails, the brief stays available', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, state.values, world.page().includes(`>${BRIEF.message}</dd>`)]).toEqual([
      'review',
      BRIEF,
      true,
    ]);
  });

  it(
    'error: when the client runs out of 10 s, it does not claim the server did not get the request',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ processing: true }));
      await world.visitor.submit();
      const state = await settled(world, 12000);
      const told = world.page().match(/data-outcome="timeout"[^>]*>([^<]*)</)?.[1] ?? '';
      expect([state.lastOutcome, state.values, told !== '', /no (se )?(recibi|envi|lleg)/i.test(told)]).toEqual([
        { kind: 'timeout' },
        BRIEF,
        true,
        false,
      ]);
    },
  );

  it(
    'error: a reply arriving just under 10 s is handled as a reply, not as a timeout',
    { timeout: 30000 },
    async () => {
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
      expect([state.mode, state.lastOutcome, waited > 8900, waited < 9500]).toEqual([
        'accepted',
        { kind: 'accepted' },
        true,
        true,
      ]);
    },
  );

  it(
    'error: a response arriving at 10.1 s, after the timeout, does not turn into a claim the server never got the request',
    { timeout: 30000 },
    async () => {
      let confirmedAt = 0;
      let arrivedAt = 0;
      const world = await atReview(
        openWith(async (path, request, forward) => {
          if (path !== '/api/lead') return forward(path, request);
          const answer = await forward(path, request);
          await pause(Math.max(0, 10100 - (performance.now() - confirmedAt)));
          arrivedAt = performance.now();
          return answer;
        }),
      );
      confirmedAt = performance.now();
      await world.visitor.submit();
      await settled(world, 12000);
      await pause(Math.max(0, 10400 - (performance.now() - confirmedAt)));
      const state = world.controller.getState();
      const told = world.page().match(/data-outcome="timeout"[^>]*>([^<]*)</)?.[1] ?? '';
      expect([
        arrivedAt - confirmedAt >= 10000,
        leadCalls(world).length,
        state.attempt,
        state.lastOutcome,
        state.values,
        told !== '',
        /no (se )?(recibi|envi|lleg)/i.test(told),
      ]).toEqual([true, 1, 1, { kind: 'timeout' }, BRIEF, true, false]);
    },
  );
});
