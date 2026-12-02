/**
 * Software-level test of REQ-0066 (docs/requirements/mensaje-brief.md): La _revisión_ bloquea las actualizaciones del asistente.
 *
 * @sdoc[REQ-0066]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, released, results, settle, snapshotOn, useProduct } from '../../support/product';

useProduct();

describe('REQ-0066 — the review blocks the assistant updates', () => {
  it('happy: asking to review with voice active closes voice and its resources before showing the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    const atShow = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => [session.closed, released(world)],
    );
    await world.visitor.review();
    expect([world.controller.getState().mode, atShow()]).toEqual(['review', [true, true]]);
  });

  it('error: with the review active and voice closed, a late proposal neither changes nor queues anything', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    await world.visitor.review();
    const shown = world.controller.getState();
    session.toolCall('call-late', 'company', 'Otra Empresa');
    await settle();
    const after = world.controller.getState();
    await world.visitor.correct();
    expect([after, results(session), world.controller.getState().values.company]).toEqual([shown, [], BRIEF.company]);
  });
});
