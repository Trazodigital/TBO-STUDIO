/**
 * Software-level test of REQ-0058 (docs/requirements/mensaje-brief.md): Continuar guarda el mensaje recortado antes de _revisión_.
 *
 * @sdoc[REQ-0058]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, open, snapshotOn, useProduct } from '../../support/product';

useProduct();

describe('REQ-0058 — Continuar stores the trimmed message before the review', () => {
  it('happy: a written message is stored as message.trim() before the brief', async () => {
    const world = await atMessage(open(), { ...BRIEF, message: `   ${BRIEF.message}  \n` });
    const message = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => world.controller.getState().values.message,
    );
    await world.visitor.review();
    expect([message(), world.page().includes(`>${BRIEF.message}</dd>`)]).toEqual([BRIEF.message, true]);
  });

  it('error: a message of spaces only is stored as an empty string', async () => {
    const world = await atMessage(open(), { ...BRIEF, message: '    ' });
    await world.visitor.review();
    expect([world.controller.getState().mode, world.controller.getState().values.message]).toEqual(['review', '']);
  });

  it('happy: pressing Continuar with an empty message saves an empty string', async () => {
    const world = await atMessage(open(), { ...BRIEF, message: '' });
    await world.visitor.review();
    expect([world.controller.getState().mode, world.controller.getState().values.message]).toEqual(['review', '']);
  });

  it('happy: line breaks inside the message are kept after trimming', async () => {
    const world = await atMessage(open(), { ...BRIEF, message: '\n  Primera línea.\nSegunda línea.\n\nTercera.  \n' });
    await world.visitor.review();
    expect([world.controller.getState().mode, world.controller.getState().values.message]).toEqual([
      'review',
      'Primera línea.\nSegunda línea.\n\nTercera.',
    ]);
  });
});
