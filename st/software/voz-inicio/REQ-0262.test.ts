/**
 * Software-level test of REQ-0262 (docs/requirements/voz-inicio.md): Con la _sesión de voz_ lista, el _panel de voz_ muestra únicamente el orbe, su estado y el micrófono.
 *
 * @sdoc[REQ-0262]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The panel is read from the page's own component tree (st/support/product.ts, livePage); the
 *   orb's state is read where the panel carries it (data-orb).
 */
import { describe, expect, it } from 'vitest';
import { findAll, livePage, open, textOf, useProduct, type PageNode, type World } from '../../support/product';

useProduct();

/** The voice panel as the visitor sees it: what it holds, the orb's state, its texts and controls. */
function panel(world: World) {
  const [card] = findAll(livePage(world).render(), (node) => node.props['data-card'] === 'voice');
  const [section] = findAll([card!], (node) => node.type === 'section');
  const parts = section!.children.filter((child): child is PageNode => typeof child !== 'string');
  return {
    parts: parts.map((part) =>
      part.props['data-orb'] !== undefined
        ? `orb ${String(part.props['data-orb'])}`
        : part.type === 'button'
          ? 'mic'
          : part.props.role === 'alert'
            ? 'notice'
            : part.props.role === 'dialog'
              ? 'confirmation'
              : textOf(part),
    ),
    card: card!,
  };
}

describe('REQ-0262 — with the voice session ready, the voice panel shows only the orb, its state and the microphone', () => {
  it('happy: with the voice session ready and no proposal to confirm, the panel shows only the orb (listening), ESCUCHANDO VOZ ACTIVA and the microphone button', async () => {
    const world = open();
    await world.startVoice();
    expect([world.controller.getState().pendingConflict, panel(world).parts]).toEqual([
      null,
      ['orb listening', 'ESCUCHANDO VOZ ACTIVA', 'mic'],
    ]);
  });

  it('edge: with the voice session ready, a heading, the Gemini Live badge and a text box do not appear in the panel', async () => {
    const world = open();
    await world.startVoice();
    const { card } = panel(world);
    expect([
      findAll([card], (node) => /^h[1-6]$/.test(node.type)).length,
      textOf(card).includes('Gemini Live'),
      findAll([card], (node) => ['input', 'textarea'].includes(node.type) || node.props.contentEditable === true)
        .length,
    ]).toEqual([0, false, 0]);
  });
});
