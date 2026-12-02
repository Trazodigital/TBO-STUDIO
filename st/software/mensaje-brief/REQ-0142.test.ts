/**
 * Software-level test of REQ-0142 (docs/requirements/mensaje-brief.md): La _revisión_ termina el canal de voz existente.
 *
 * @sdoc[REQ-0142]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, snapshotOn, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0142 — the review ends the existing voice channel', () => {
  it('happy: with a voice session active, asking to review closes the WSS before showing the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    const closedAtShow = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => session.closed,
    );
    await world.visitor.review();
    expect([closedAtShow(), world.trace.indexOf('live:close') > world.trace.indexOf('live:connect')]).toEqual([
      true,
      true,
    ]);
  });

  it('error: asking to review with no voice session does not need to open one to close it', async () => {
    const world = await atMessage();
    await world.visitor.review();
    expect([world.controller.getState().mode, world.live.connects, tokenCalls(world), world.audio.tracks]).toEqual([
      'review',
      [],
      [],
      [],
    ]);
  });
});
