/**
 * End-to-end test of REQ-0002 (docs/requirements/sistema.md): El formulario conserva un estado único para escritura y voz.
 *
 * @sdoc[REQ-0002]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, recovered, settle, useProduct } from '../support/product';

useProduct();

describe('REQ-0002 — the form keeps one state for typing and voice', () => {
  it('happy: a value accepted by voice shows in the form', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    expect([world.controller.getState().values.company, world.page().includes(`value="${BRIEF.company}"`)]).toEqual([
      BRIEF.company,
      true,
    ]);
  });

  it('error: when the voice fails, the accepted value stays', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    session.drop();
    const state = await recovered(world);
    expect([state.values.company, world.page().includes(`value="${BRIEF.company}"`)]).toEqual([BRIEF.company, true]);
  });
});
