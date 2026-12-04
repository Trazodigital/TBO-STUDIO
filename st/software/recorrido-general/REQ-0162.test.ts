/**
 * Software-level test of REQ-0162 (docs/requirements/recorrido-general.md): Las propuestas integradas se evalúan antes de actualizar datos.
 *
 * @sdoc[REQ-0162]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0162 — integrated proposals are judged before the data changes', () => {
  it('happy: a valid and accepted llenar_campo shows the datum in the form and in the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', 'Acme Norte');
    await settle();
    await world.visitor.decide('accept');
    await world.visitor.review();
    expect([world.controller.getState().values.company, world.page().includes('>Acme Norte</dd>')]).toEqual([
      'Acme Norte',
      true,
    ]);
  });

  it('error: an invalid code keeps the earlier datum', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    session.toolCall('call-budget', 'budget', '50k');
    await settle();
    await world.visitor.review();
    expect([world.controller.getState().values.budget, world.page().includes('$10,000 – $20,000 MXN')]).toEqual([
      BRIEF.budget,
      true,
    ]);
  });
});
