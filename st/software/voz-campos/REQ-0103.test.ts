/**
 * Software-level test of REQ-0103 (docs/requirements/voz-campos.md): La voz no reconecta sin una nueva pulsación.
 *
 * @sdoc[REQ-0103]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, pause, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0103 — voice does not reconnect without a new press', () => {
  it('happy: with the session interrupted and the visitor still in capture, voice stays closed', async () => {
    const world = open();
    const session = await world.startVoice();
    session.drop();
    await recovered(world);
    await pause(500);
    await world.visitor.type('company', BRIEF.company);
    expect([
      world.controller.getState().mode,
      world.live.connects.length,
      world.page().includes('data-orb="solving"'),
    ]).toEqual(['capture', 1, true]);
  });

  it('error: with the provider available again, it does not reconnect by itself', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    world.live.script = 'ready';
    await pause(1000);
    expect([world.live.connects.length, tokenCalls(world).length, world.controller.getState().mode]).toEqual([
      1,
      1,
      'capture',
    ]);
  });
});
