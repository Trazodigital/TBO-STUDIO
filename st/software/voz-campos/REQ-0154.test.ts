/**
 * Software-level test of REQ-0154 (docs/requirements/voz-campos.md): El canal devuelve el identificador de resolución de la herramienta.
 *
 * @sdoc[REQ-0154]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 * - A manual conflict is a field the visitor typed by hand before the voice proposes another
 *   value for it.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0154 — the channel answers with the tool call resolution id', () => {
  it('happy: whether the proposal is applied or refused, the toolResponse carries the same id', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('id-applied', 'phone', BRIEF.phone);
    session.toolCall('id-invalid', 'nombre', BRIEF.name);
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('id-turned-down', 'company', BRIEF.company);
    await settle();
    await world.visitor.decide('keep');
    expect(results(session)).toEqual([
      ['id-applied', 'ok'],
      ['id-invalid', 'error'],
      ['id-turned-down', 'rejected'],
    ]);
  });

  it('error: with the channel closed, no answer is sent through another channel', async () => {
    const world = open();
    const old = await world.startVoice();
    await world.visitor.pressMic();
    old.toolCall('id-late', 'phone', BRIEF.phone);
    const next = await world.startVoice();
    await settle();
    expect([old.toolResponses, next.toolResponses]).toEqual([[], []]);
  });
});
