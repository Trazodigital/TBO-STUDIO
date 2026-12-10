/**
 * Software-level test of REQ-0248 (docs/requirements/presentacion.md): La sección de ventajas muestra únicamente su título y tres tarjetas.
 *
 * @sdoc[REQ-0248]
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
 * - A subtitle would be a line of text outside the three cards other than the title; the icon is the
 *   card's svg (lucide-react).
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct, type PageNode } from '../../support/product';

useProduct();

describe('REQ-0248 — the advantages section shows only its title and three cards', () => {
  it('happy: advantages hold the title ¿Por qué elegir TBO Studio? and three cards with icon, tag, title and text', () => {
    const site = openSite();
    const ventajas = partOf(site.render(), 'ventajas');
    const cards = findAll([ventajas], (node) => node.props['data-card'] !== undefined);
    const parts = cards.map((card) => (card.children as PageNode[]).map((child) => child.type));
    const titles = findAll([ventajas], (node) => node.type === 'h2').map(textOf);
    expect([titles, parts, textOf(ventajas)]).toEqual([
      ['¿Por qué elegir TBO Studio?'],
      [
        ['svg', 'p', 'h3', 'p'],
        ['svg', 'p', 'h3', 'p'],
        ['svg', 'p', 'h3', 'p'],
      ],
      ['¿Por qué elegir TBO Studio?', ...cards.map(textOf)].join(''),
    ]);
  });

  it('edge: Diferenciales Clave, a subtitle and Conoce más do not appear in advantages', () => {
    const site = openSite();
    const ventajas = partOf(site.render(), 'ventajas');
    const outsideCards = findAll([ventajas], (node) => ['p', 'h3', 'h4', 'a', 'button'].includes(node.type)).filter(
      (node) =>
        findAll(
          [ventajas],
          (card) => card.props['data-card'] !== undefined && findAll([card], (inner) => inner === node).length > 0,
        ).length === 0,
    );
    expect([
      textOf(ventajas).includes('Diferenciales Clave'),
      textOf(ventajas).includes('Conoce más'),
      outsideCards,
    ]).toEqual([false, false, []]);
  });
});
