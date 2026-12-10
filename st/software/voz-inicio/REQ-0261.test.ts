/**
 * Software-level test of REQ-0261 (docs/requirements/voz-inicio.md): En reposo, el _panel de voz_ muestra en _captura_ únicamente el orbe, su estado y el micrófono.
 *
 * @sdoc[REQ-0261]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The panel is read from the page's own component tree (st/support/product.ts, livePage); the orb
 *   is drawn on a canvas, so its state is read where the panel carries it (data-orb).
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

describe('REQ-0261 — at rest, the voice panel shows in capture only the orb, its state and the microphone', () => {
  it('happy: in capture with voice at rest and no earlier voice failure, denied permission or missing microphone, the panel shows only the orb (solving), MODO REPOSO ACTIVO and the microphone button', () => {
    const world = open();
    expect([world.controller.getState().mode, panel(world).parts]).toEqual([
      'capture',
      ['orb solving', 'MODO REPOSO ACTIVO', 'mic'],
    ]);
  });

  it('edge: in capture with voice at rest, a heading, the Gemini Live badge and a text box do not appear in the panel', () => {
    const { card } = panel(open());
    expect([
      findAll([card], (node) => /^h[1-6]$/.test(node.type)).length,
      textOf(card).includes('Gemini Live'),
      findAll([card], (node) => ['input', 'textarea'].includes(node.type) || node.props.contentEditable === true)
        .length,
    ]).toEqual([0, false, 0]);
  });
});
