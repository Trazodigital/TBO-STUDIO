/**
 * Software-level test of REQ-0082 (docs/requirements/envio.md): El reintento confirmado inicia un ciclo independiente.
 *
 * @sdoc[REQ-0082]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the client's own bound (10 s, REQ-0144)
 *   ends the wait. These tests wait for that bound in real time.
 * - The failure before a retry whose reply comes through is the browser's network answering the
 *   first attempt with HTTP 500 (as REQ-0077's late error); the retry is handed on to the real
 *   lead-submitter.
 * - "A response 9.9 s after the retry is handled normally" is tried with a reply the browser's
 *   network holds until 9000 ms after the retry, 500 ms inside the client's own 9.5 s bound
 *   (frontend design, lead-client; the architect's answer on PR #32), as REQ-0073 does for a first
 *   attempt, in real time. A reply at 9.9 s would land after that bound. Whether the criteria's
 *   "10 s" means the client's own wait or the end-to-end ceiling is the person's to decide (raised by
 *   the reviewer on PR #34); this value follows the 9.5 s bound until that reading is given.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, openSilentLead, openWith, pause, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0082 — a confirmed retry starts an independent cycle', () => {
  it(
    'happy: with the brief kept after a failure, a confirmed retry sets a new pending, a new POST and a new 10 s timer',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ answered: 1 }));
      world.outside.webhook.script = 'server-error';
      await world.visitor.submit();
      await settled(world);
      const retriedAt = performance.now();
      await world.visitor.submit();
      const pending = world.controller.getState();
      const ended = await settled(world, 12000);
      const waitedSeconds = (performance.now() - retriedAt) / 1000;
      expect([
        pending.mode,
        pending.pendingAttempt,
        leadCalls(world).length,
        ended.lastOutcome,
        waitedSeconds <= 10,
      ]).toEqual(['submitting', 2, 2, { kind: 'timeout' }, true]);
    },
  );

  it(
    'error: the timer of the earlier attempt, already expired, is not reused for the new one',
    { timeout: 40000 },
    async () => {
      const world = await atReview(openSilentLead());
      await world.visitor.submit();
      await settled(world, 12000);
      const retriedAt = performance.now();
      await world.visitor.submit();
      await settled(world, 12000);
      const waitedSeconds = (performance.now() - retriedAt) / 1000;
      expect([world.controller.getState().attempt, waitedSeconds > 9, waitedSeconds <= 10]).toEqual([2, true, true]);
    },
  );

  it(
    'happy: a retry whose reply arrives just inside the bound is handled as a reply, accepted for attempt 2',
    { timeout: 30000 },
    async () => {
      let seen = 0;
      let retriedAt = 0;
      const world = await atReview(
        openWith(async (path, request, forward) => {
          if (path !== '/api/lead') return forward(path, request);
          seen += 1;
          if (seen === 1) return new Response(JSON.stringify({ error: 'internal' }), { status: 500 });
          const answer = await forward(path, request);
          await pause(Math.max(0, 9000 - (performance.now() - retriedAt)));
          return answer;
        }),
      );
      await world.visitor.submit();
      await settled(world);
      retriedAt = performance.now();
      await world.visitor.submit();
      const ended = await settled(world, 12000);
      const waited = performance.now() - retriedAt;
      expect([
        ended.mode,
        ended.attempt,
        ended.lastOutcome,
        leadCalls(world).length,
        waited > 8900,
        waited < 9500,
      ]).toEqual(['accepted', 2, { kind: 'accepted' }, 2, true, true]);
    },
  );
});
