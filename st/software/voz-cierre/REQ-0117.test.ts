/**
 * Software-level test of REQ-0117 (docs/requirements/voz-cierre.md): La nueva activación repite el permiso antes de emisión.
 *
 * @sdoc[REQ-0117]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, openSilentIssuer, settle, tokenCalls, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0117 — a new activation asks for the permission again before the issuance', () => {
  it('happy: in capture after a close, pressing the microphone again checks the permission before the token', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    const from = world.trace.length;
    await world.startVoice();
    expect(world.trace.slice(from)).toEqual(['microphone:grant', 'POST /api/voice-token', 'live:connect']);
  });

  it('error: with the start already pending, further presses are blocked', async () => {
    const world = openSilentIssuer();
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-starting');
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await settle();
    expect([
      world.trace.filter((step) => step.startsWith('microphone:')).length,
      tokenCalls(world).length,
      world.page().includes('disabled=""'),
    ]).toEqual([1, 1, true]);
  });
});
