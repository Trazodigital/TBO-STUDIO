/**
 * Software-level test of REQ-0238 (docs/requirements/presentacion.md): La navbar sale de la pantalla con el scroll.
 *
 * @sdoc[REQ-0238]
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
 * - The navbar is in view while the window still holds the top of #inicio, where it sits (absolute,
 *   top-0, not fixed or sticky), 80 px high (test data); a navbar pinned to the window would count
 *   as always in view.
 */
import { describe, expect, it } from 'vitest';
import { classesOf, navOf, openSite, partOf, useProduct, type Site } from '../../support/product';

useProduct();

/** Assumption: the navbar's height, from its padding (py-6) and its line of text. */
const NAV_HEIGHT = 80;

/** Whether the navbar is in the window: it sits at the top of #inicio and scrolls with the page. */
function navInView(site: Site): boolean {
  const tree = site.render();
  const nav = navOf(tree);
  const anchored =
    partOf(tree, 'inicio').children.includes(nav) &&
    classesOf(nav).includes('absolute') &&
    classesOf(nav).includes('top-0');
  const pinned = ['fixed', 'sticky'].some((name) => classesOf(nav).includes(name));
  if (!anchored || pinned) return true; // a pinned navbar would never leave the screen
  const top = site.window.layout.inicio.top;
  return site.window.y() < top + NAV_HEIGHT;
}

describe('REQ-0238 — the navbar leaves the screen with the scroll', () => {
  it('happy: going down from the first panel to the inquiry, the navbar is no longer in view', async () => {
    const site = openSite();
    await site.videoResult();
    const atFirst = navInView(site);
    for (let presses = 0; presses < 20 && site.window.y() < site.window.layout.captura.top; presses += 1) {
      site.window.key('PageDown');
      await site.window.wait(200);
    }
    expect([atFirst, site.window.share('captura') > 0, navInView(site)]).toEqual([true, true, false]);
  });

  it('edge: going up from the inquiry to the first panel, the navbar is in view again', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.captura.top);
    await site.window.wait(200);
    const atInquiry = navInView(site);
    for (let presses = 0; presses < 20 && site.window.y() > 0; presses += 1) {
      site.window.key('PageUp');
      await site.window.wait(200);
    }
    expect([atInquiry, navInView(site)]).toEqual([false, true]);
  });
});
