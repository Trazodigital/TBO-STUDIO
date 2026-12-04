/**
 * Software-level test of REQ-0158 (docs/requirements/voz-cierre.md): La nueva conversación recibe el contexto conservado.
 *
 * @sdoc[REQ-0158]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, position, recovered, useProduct } from '../../support/product';

useProduct();

describe('REQ-0158 — the new conversation gets the kept context', () => {
  it('happy: when the new session is ready, the conversation starts with the captured data as context', async () => {
    const world = await atQuestions();
    await world.startVoice();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    const context = next.contexts[0];
    expect([context?.turns[0]?.role, context?.turns[0]?.parts[0]?.text.includes(`email: ${BRIEF.email}`)]).toEqual([
      'user',
      true,
    ]);
  });

  it('error: when the new session fails, the local data is not lost', async () => {
    const world = await atQuestions();
    await world.startVoice();
    await world.visitor.pressMic();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    const state = await recovered(world);
    expect([state.values.name, state.values.email, position(world)]).toEqual([BRIEF.name, BRIEF.email, 0]);
  });
});
