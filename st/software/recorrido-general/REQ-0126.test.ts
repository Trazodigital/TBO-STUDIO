/**
 * Software-level test of REQ-0126 (docs/requirements/recorrido-general.md): La _revisión_ integrada utiliza un _brief_ estable.
 *
 * @sdoc[REQ-0126]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import {
  atMessage,
  atReview,
  BRIEF,
  leadCalls,
  released,
  results,
  settle,
  settled,
  snapshotOn,
  useProduct,
} from '../../support/product';

useProduct();

describe('REQ-0126 — the integrated review uses a stable brief', () => {
  it('happy: once capture is done, asking to review closes voice and blocks the AI before the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    const atShow = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => [session.closed, released(world)],
    );
    await world.visitor.review();
    session.toolCall('call-late', 'name', 'Otro Nombre');
    await settle();
    expect([atShow(), world.controller.getState().values.name, results(session)]).toEqual([
      [true, true],
      BRIEF.name,
      [],
    ]);
  });

  it('error: changing a datum back in capture requires a new review', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('company', 'Acme Norte');
    await world.visitor.submit();
    const unsent = leadCalls(world).length;
    await world.visitor.review();
    await world.visitor.submit();
    await settled(world);
    expect([unsent, JSON.parse(leadCalls(world)[0]?.body ?? '{}').company]).toEqual([0, 'Acme Norte']);
  });
});
