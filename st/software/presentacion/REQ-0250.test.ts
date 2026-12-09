/**
 * Software-level test of REQ-0250 (docs/requirements/presentacion.md): Las tarjetas de ventajas aparecen al entrar en pantalla.
 *
 * @sdoc[REQ-0250]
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
 * - Advantages come into view when the scripted IntersectionObserver reports them in the window
 *   (st/support/product.ts): 300 px of the 900 px section in view is past its entrance threshold.
 *   The entrance is the cards' CSS transition from hidden (opacity-0, translated) to shown, which a
 *   browser runs.
 */
import { describe, expect, it } from 'vitest';
import { classesOf, findAll, openSite, partOf, useProduct, type Site } from '../../support/product';

useProduct();

/** Whether each card of advantages is shown, and whether it enters with an animation. */
function cards(site: Site) {
  return findAll([partOf(site.render(), 'ventajas')], (node) => node.props['data-card'] !== undefined).map((card) => ({
    shown: !classesOf(card).includes('opacity-0'),
    animated: classesOf(card).includes('transition-all'),
  }));
}

describe('REQ-0250 — the advantages cards appear as they come into view', () => {
  it('happy: without reduced motion and with advantages off screen, reaching advantages makes the three cards enter with an animation and stay visible', async () => {
    const site = openSite({ reducedMotion: false });
    await site.videoResult();
    await site.window.wait(50);
    const offScreen = cards(site);
    site.window.drag(site.window.layout.ventajas.top - 300);
    await site.window.wait(50);
    const entered = cards(site);
    await site.window.wait(2000);
    const hidden = { shown: false, animated: true };
    const visible = { shown: true, animated: true };
    expect([offScreen, entered, cards(site)]).toEqual([
      [hidden, hidden, hidden],
      [visible, visible, visible],
      [visible, visible, visible],
    ]);
  });

  it('edge: with the cards already shown, leaving advantages and coming back leaves them visible', async () => {
    const site = openSite({ reducedMotion: false });
    await site.videoResult();
    site.window.drag(site.window.layout.ventajas.top);
    await site.window.wait(50);
    site.window.drag(0);
    await site.window.wait(1500);
    const away = cards(site);
    site.window.drag(site.window.layout.ventajas.top);
    await site.window.wait(50);
    const visible = { shown: true, animated: true };
    expect([away, cards(site)]).toEqual([
      [visible, visible, visible],
      [visible, visible, visible],
    ]);
  });
});
