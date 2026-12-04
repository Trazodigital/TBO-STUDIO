/**
 * Software-level test of REQ-0118 (docs/requirements/voz-cierre.md): La nueva activación no reutiliza la autorización consumida.
 *
 * @sdoc[REQ-0118]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, useProduct } from '../../support/product';

useProduct();

describe('REQ-0118 — a new activation does not reuse the spent authorization', () => {
  it('happy: with the earlier session closed, starting voice again asks for a new single-use credential', async () => {
    const world = open();
    const first = await world.startVoice();
    await world.visitor.pressMic();
    const second = await world.startVoice();
    const uses = world.outside.gemini.calls.map((call) => call.body.uses);
    expect([uses, second.apiKey, second.apiKey !== first.apiKey]).toEqual([
      [1, 1],
      world.outside.gemini.issued[1],
      true,
    ]);
  });

  it('error: when the new issuance fails, the earlier token is not reused', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    expect([world.live.connects.length, world.controller.getState().voiceError]).toEqual([
      1,
      { cause: 'failure', code: 'provider_busy' },
    ]);
  });
});
