/**
 * Software-level test of REQ-0100 (docs/requirements/voz-campos.md): Las propuestas de una sesión cerrada se descartan.
 *
 * @sdoc[REQ-0100]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 */
import { describe, expect, it } from 'vitest';
import { open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0100 — proposals of a closed session are discarded', () => {
  it('happy: an old llenar_campo arriving after the session closed neither changes nor queues anything', async () => {
    const world = open();
    const old = await world.startVoice();
    await world.visitor.pressMic();
    old.toolCall('call-old', 'company', 'Vieja SA');
    await settle();
    const next = await world.startVoice();
    await settle();
    expect([world.controller.getState().values.company, results(old), results(next)]).toEqual(['', [], []]);
  });

  it('error: with another voice session open, the old call is not answered through the new one', async () => {
    const world = open();
    const old = await world.startVoice();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    old.toolCall('call-old', 'company', 'Vieja SA');
    await settle();
    expect([next.toolResponses, old.toolResponses, world.controller.getState().values.company]).toEqual([[], [], '']);
  });
});
