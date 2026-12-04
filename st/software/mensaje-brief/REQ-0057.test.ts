/**
 * Software-level test of REQ-0057 (docs/requirements/mensaje-brief.md): El mensaje opcional admite saltos de línea sin submit.
 *
 * @sdoc[REQ-0057]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Enter in the message textarea is a line break the browser writes into the value; the
 *   scripted visitor types it as "\n" (the textarea has no key handler, and the stack has no
 *   DOM to press a key in).
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, open, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0057 — the optional message takes line breaks without submitting', () => {
  it('happy: Enter on the active message question inserts a line break in a three-row textarea', async () => {
    const world = await atMessage();
    await world.visitor.type('message', 'Primera línea\nSegunda línea');
    const textarea = world.page().match(/<textarea[^>]*>/)?.[0] ?? '';
    const { mode, values } = world.controller.getState();
    expect([textarea.includes('name="message"'), textarea.includes('rows="3"')]).toEqual([true, true]);
    expect([mode, position(world), values.message]).toEqual(['capture', 'message', 'Primera línea\nSegunda línea']);
  });

  it('edge: with the message empty, Enter neither sends nor moves on', async () => {
    const world = await atMessage(open(), { ...BRIEF, message: '' });
    await world.visitor.type('message', '\n');
    expect([world.controller.getState().mode, position(world), world.network.calls]).toEqual([
      'capture',
      'message',
      [],
    ]);
  });
});
