/**
 * Software-level test of REQ-0155 (docs/requirements/voz-cierre.md): El _visitante_ puede continuar sin reactivar voz.
 *
 * @sdoc[REQ-0155]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, open, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0155 — the visitor can go on without turning voice on again', () => {
  it('happy: with voice closed, going on typing completes the capture by hand', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    await world.visitor.captureAll();
    await world.visitor.review();
    expect([world.controller.getState().mode, world.controller.getState().values]).toEqual(['review', BRIEF]);
  });

  it('error: coming back from the brief, voice stays off', async () => {
    const world = await atMessage();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    await settle();
    expect([
      world.controller.getState().mode,
      world.page().includes('data-orb="solving"'),
      world.live.connects.length,
    ]).toEqual(['capture', true, 1]);
  });
});
