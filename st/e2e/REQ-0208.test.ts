/**
 * End-to-end test of REQ-0208 (docs/requirements/sistema.md): El producto presenta TBO alrededor de la consulta en una misma página.
 *
 * @sdoc[REQ-0208]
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
 * - "Without changing page" is no document loaded: the site's tab leaves for no other address and
 *   the browser requests nothing, the same page load going on throughout (the same landing
 *   controller).
 * - The visitor decides to start an inquiry by the means the place offers: the arrow on the second
 *   and third panels, the navbar's FORMULARIO & VOZ on the first, and the footer's further down.
 */
import { describe, expect, it } from 'vitest';
import {
  findAll,
  navOf,
  openSite,
  panelsOf,
  partOf,
  restPoints,
  textOf,
  tour,
  useProduct,
  type PageNode,
  type Site,
} from '../support/product';

useProduct();

/** The link or arrow the visitor uses, from where they are, to start an inquiry. */
function startFrom(site: Site): PageNode {
  const tree = site.render();
  const shown = panelsOf(tree).find((panel) => panel.visible && site.window.share('inicio') > 0);
  const [arrow] = shown === undefined ? [] : findAll([shown.node], (node) => node.type === 'a');
  if (arrow !== undefined) return arrow;
  const scope = site.window.share('inicio') > 0 ? navOf(tree) : partOf(tree, 'footer');
  return findAll([scope], (node) => node.type === 'a' && node.props.href === '#captura')[0]!;
}

describe('REQ-0208 — the product presents TBO around the inquiry on one same page', () => {
  it('happy: with the site open, going through the page the visitor finds the presentation and the inquiry without changing page', async () => {
    const site = openSite();
    await site.videoResult();
    const seen = new Set<string>();
    const page = site.landing;
    const record = () => {
      const tree = site.render();
      panelsOf(tree)
        .filter((panel) => panel.visible)
        .forEach((panel) => seen.add(`panel ${panel.index + 1}`));
      for (const part of ['captura', 'ventajas', 'preguntas', 'footer'] as const)
        if (site.window.share(part) > 0) seen.add(part);
    };
    record();
    for (let presses = 0; presses < 40 && site.window.share('footer') === 0; presses += 1) {
      site.window.key('PageDown');
      await site.window.wait(200);
      record();
    }
    await tour(site);
    record();
    expect([
      [...seen].sort(),
      textOf(partOf(site.render(), 'captura')).includes('Inicia una consulta'),
      site.window.left,
      site.network.calls,
      site.landing === page,
    ]).toEqual([['captura', 'footer', 'panel 1', 'panel 2', 'panel 3', 'preguntas', 'ventajas'], true, [], [], true]);
  });

  it('edge: from anywhere in the presentation, deciding to start an inquiry reaches the inquiry section without loading another page', async () => {
    const site = openSite();
    await site.videoResult();
    const { layout } = site.window;
    const places = [...restPoints(site.window), layout.ventajas.top, layout.preguntas.top, layout.footer.top];
    const reached = [];
    for (const at of places) {
      site.window.drag(at);
      await site.window.wait(1300);
      const { prevented } = site.press(startFrom(site));
      await site.window.wait(1300);
      reached.push([prevented, site.window.share('captura') === site.window.height()]);
    }
    expect([reached, site.window.left, site.window.tabs, site.network.calls]).toEqual([
      places.map(() => [true, true]),
      [],
      [],
      [],
    ]);
  });
});
