/**
 * Software-level test of REQ-0249 (docs/requirements/presentacion.md): Cada tarjeta de ventajas muestra su texto aprobado.
 *
 * @sdoc[REQ-0249]
 *
 * Reaches the software only from outside (st/support/product.ts, openSite): the visitor and the
 * browser at the page — its window's scroll, wheel, touch and keys, its document, the <video>, the
 * reduced-motion query and the IntersectionObserver — the two functions over their HTTP interfaces,
 * and Gemini, the lead webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The stack has no browser engine (no DOM test environment; Playwright is not installed): the page
 *   is its own component tree with its effects (openSite), its layout the scripted one
 *   (st/support/product.ts: a 1000 px window, the panel track 3800 px, then the inquiry, advantages,
 *   questions and footer), a smooth scroll is taken as done at once, and what the page shows is read
 *   from the elements it renders, their attributes and their Tailwind classes.
 * - The quotation marks « » of the requirement delimit the literal texts and are not part of them.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct } from '../../support/product';

useProduct();

/** The tag, title and text the `index`-th card of advantages reads. */
function card(index: number) {
  const site = openSite();
  const cards = findAll([partOf(site.render(), 'ventajas')], (node) => node.props['data-card'] !== undefined);
  return findAll([cards[index]!], (node) => ['p', 'h3'].includes(node.type)).map(textOf);
}

describe('REQ-0249 — each advantages card shows its approved text', () => {
  it('happy: the first card says Velocidad, «Escribe o habla» and its text', () => {
    expect(card(0)).toEqual([
      'Velocidad',
      'Escribe o habla',
      'Completa la consulta con el teclado o con la voz. Puedes alternar cuando quieras.',
    ]);
  });

  it('happy: the second card says Privacidad, «Tú decides qué se envía» and its text', () => {
    expect(card(1)).toEqual([
      'Privacidad',
      'Tú decides qué se envía',
      'El micrófono se activa sólo cuando lo pulsas. La consulta llega a TBO sólo cuando la confirmas.',
    ]);
  });

  it('happy: the third card says Rendimiento, «Todo en un resumen» and its text', () => {
    expect(card(2)).toEqual([
      'Rendimiento',
      'Todo en un resumen',
      'TBO recibe tu contacto y los detalles del proyecto juntos, listos para revisar.',
    ]);
  });
});
