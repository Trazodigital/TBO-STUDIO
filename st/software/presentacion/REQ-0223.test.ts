/**
 * Software-level test of REQ-0223 (docs/requirements/presentacion.md): La flecha de un _panel narrativo_ lleva a la _sección de consulta_.
 *
 * @sdoc[REQ-0223]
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
 * - "Without stopping at the third" is the page making one single move, straight to the top of
 *   #captura, and never to the third panel's rest point.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, panelsOf, restPoints, useProduct, type Site } from '../../support/product';

useProduct();

/** The visitor on panel `panel` presses its arrow; the page's moves from then on. */
async function pressArrow(site: Site, panel: number) {
  site.window.drag(restPoints(site.window)[panel - 1]!);
  await site.window.wait(200);
  const shown = panelsOf(site.render()).find((each) => each.visible);
  const [arrow] = findAll([shown!.node], (node) => node.type === 'a');
  const before = site.window.moves.length;
  site.press(arrow!);
  await site.window.wait(1300);
  return site.window.moves.slice(before);
}

describe('REQ-0223 — the arrow of a narrative panel leads to the inquiry', () => {
  it('happy: on the third panel, pressing its arrow scrolls the page to the inquiry', async () => {
    const site = openSite();
    await site.videoResult();
    const moves = await pressArrow(site, 3);
    expect([moves, site.window.share('captura')]).toEqual([
      [{ top: site.window.layout.captura.top, behavior: 'smooth' }],
      site.window.height(),
    ]);
  });

  it('edge: on the second panel, pressing its arrow scrolls the page to the inquiry without stopping at the third', async () => {
    const site = openSite();
    await site.videoResult();
    const moves = await pressArrow(site, 2);
    expect([moves, site.window.share('captura')]).toEqual([
      [{ top: site.window.layout.captura.top, behavior: 'smooth' }],
      site.window.height(),
    ]);
  });
});
