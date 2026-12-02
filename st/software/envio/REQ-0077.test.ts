/**
 * Software-level test of REQ-0077 (docs/requirements/envio.md): Una respuesta tardía no sustituye el resultado de un nuevo intento.
 *
 * @sdoc[REQ-0077]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the client's own bound (10 s, REQ-0144)
 *   ends the wait. These tests wait for that bound in real time.
 * - A late answer is the answer of an attempt the client already gave up on (its 10 s bound
 *   passed), let through by the browser's network after the visitor confirmed a new attempt.
 */
import { describe, expect, it } from 'vitest';
import { atReview, openWith, pause, settled, useProduct } from '../../support/product';

useProduct();

/** A promise and the function that settles it. */
function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

/** A visitor whose first attempt timed out, its answer held, and whose second attempt is pending. */
async function retryWhileLate() {
  const first = deferred();
  const second = deferred();
  let seen = 0;
  const world = await atReview(
    openWith(async (path, request, forward) => {
      if (path !== '/api/lead') return forward(path, request);
      seen += 1;
      await (seen === 1 ? first.promise : second.promise);
      return forward(path, request);
    }),
  );
  await world.visitor.submit();
  await settled(world, 12000);
  const retriedAt = performance.now();
  await world.visitor.submit();
  first.resolve();
  await pause(300);
  return { world, second, retriedAt };
}

describe('REQ-0077 — a late answer does not replace the result of a new attempt', () => {
  it(
    'happy: an earlier attempt answer that arrives after another started is ignored for the new one',
    { timeout: 30000 },
    async () => {
      const { world, second } = await retryWhileLate();
      const during = world.controller.getState();
      second.resolve();
      const done = await settled(world);
      expect([during.mode, during.pendingAttempt, done.mode, done.attempt]).toEqual(['submitting', 2, 'accepted', 2]);
    },
  );

  it('error: the current attempt, still pending, keeps its state and its own timer', { timeout: 40000 }, async () => {
    const { world, retriedAt } = await retryWhileLate();
    const during = world.controller.getState();
    const ended = await settled(world, 12000);
    const waitedSeconds = (performance.now() - retriedAt) / 1000;
    expect([during.mode, during.pendingAttempt, ended.lastOutcome, waitedSeconds > 9, waitedSeconds <= 10]).toEqual([
      'submitting',
      2,
      { kind: 'timeout' },
      true,
      true,
    ]);
  });
});
