/**
 * Software-level test of REQ-0246 (docs/requirements/presentacion.md): La _sección de consulta_ distribuye el formulario y el _panel de voz_ según el ancho de la ventana.
 *
 * @sdoc[REQ-0246]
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
 * - The layout is read from the grid's Tailwind classes as Tailwind 3 defines them (lg is 1024 px):
 *   two columns of 72fr and 28fr share the width left after the gap, 72 % and 28 % of it; one column
 *   stacks the cards in document order.
 */
import { describe, expect, it } from 'vitest';
import { classesOf, displayed, findAll, openSite, partOf, useProduct, type PageNode } from '../../support/product';

useProduct();

/** The inquiry's grid as a window `width` px wide lays it out: its columns and the cards in order. */
function layoutAt(tree: (PageNode | string)[], width: number) {
  const [grid] = findAll(
    displayed([partOf(tree, 'captura')], width),
    (node) =>
      findAll(node.children, (child) => child.props['data-card'] === 'form').length > 0 &&
      classesOf(node).includes('grid'),
  );
  const classes = classesOf(grid!);
  const columns = width >= 1024 ? classes.find((name) => name.startsWith('lg:grid-cols-'))?.slice(3) : undefined;
  return {
    columns: columns ?? classes.find((name) => name.startsWith('grid-cols-')),
    cards: (grid!.children as PageNode[]).map((card) => card.props['data-card']),
  };
}

describe("REQ-0246 — the inquiry section lays out the form and the voice panel by the window's width", () => {
  it('happy: in a window of 1024 px or more, the form is on the left with 72 % of the width and the voice panel on the right with 28 %, the gap between them aside', () => {
    const site = openSite();
    expect([layoutAt(site.render(), 1024), layoutAt(site.render(), 1440)]).toEqual([
      { columns: 'grid-cols-[72fr_28fr]', cards: ['form', 'voice'] },
      { columns: 'grid-cols-[72fr_28fr]', cards: ['form', 'voice'] },
    ]);
  });

  it('edge: in a window of 1023 px or less, the form comes first and the voice panel below it', () => {
    const site = openSite();
    expect([layoutAt(site.render(), 1023), layoutAt(site.render(), 375)]).toEqual([
      { columns: 'grid-cols-1', cards: ['form', 'voice'] },
      { columns: 'grid-cols-1', cards: ['form', 'voice'] },
    ]);
  });
});
