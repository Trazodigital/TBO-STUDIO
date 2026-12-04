/**
 * End-to-end test of REQ-0026 (docs/requirements/sistema.md): El navegador responde a las propuestas de campos por el canal de voz vigente.
 *
 * @sdoc[REQ-0026]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's proposals are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`).
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../support/product';

useProduct();

describe('REQ-0026 — the browser answers field proposals on the current voice channel', () => {
  it('happy: receiving llenar_campo, it returns the result on the same channel', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    expect(results(session)).toEqual([['call-phone', 'ok']]);
  });

  it('error: a proposal received after the close is not answered through another session', async () => {
    const world = open();
    const old = await world.startVoice();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    old.toolCall('call-late', 'phone', BRIEF.phone);
    await settle();
    expect([old.toolResponses, next.toolResponses, world.controller.getState().values.phone]).toEqual([[], [], '']);
  });
});
