/**
 * Software-level test of REQ-0224 (docs/requirements/presentacion.md): El _centrado automático_ acomoda cada sección que cabe en la ventana.
 *
 * @sdoc[REQ-0224]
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
 * - Advantages are 900 px and questions 1100 px high in a 1000 px window (test data); the visitor
 *   neither focuses nor presses anything in the inquiry and reduced motion is off.
 * - The visitor has stopped once 200 ms pass without scrolling.
 */
import { describe, expect, it } from 'vitest';
import { openSite, useProduct, type Site } from '../../support/product';

useProduct();

/** The visitor scrolls with the wheel from `from` to `to` in 100 px events, and stops; the page's moves then. */
async function scrollAndStop(site: Site, from: number, to: number) {
  site.window.drag(from);
  await site.window.wait(200);
  const before = site.window.moves.length;
  const step = Math.sign(to - from) * 100;
  while (Math.abs(to - site.window.y()) >= 100) {
    site.window.wheel(step);
    await site.window.wait(16);
  }
  await site.window.wait(200);
  return site.window.moves.slice(before);
}

const centreOf = (site: Site) => {
  const { ventajas } = site.window.layout;
  return ventajas.top - (site.window.height() - ventajas.height) / 2;
};

describe('REQ-0224 — the automatic centring settles each section that fits in the window', () => {
  it('happy: going down and stopping with advantages filling most of the window, the page scrolls smoothly to centre it', async () => {
    const site = openSite();
    await site.videoResult();
    const { ventajas } = site.window.layout;
    const moves = await scrollAndStop(site, ventajas.top - 600, ventajas.top - 100);
    expect([ventajas.height < site.window.height(), moves, site.window.y()]).toEqual([
      true,
      [{ top: centreOf(site), behavior: 'smooth' }],
      centreOf(site),
    ]);
  });

  it('happy: going up and stopping with advantages filling most of the window, the page scrolls smoothly to centre it', async () => {
    const site = openSite();
    await site.videoResult();
    const { ventajas } = site.window.layout;
    const moves = await scrollAndStop(site, ventajas.top + 700, ventajas.top + 100);
    expect([moves, site.window.y()]).toEqual([[{ top: centreOf(site), behavior: 'smooth' }], centreOf(site)]);
  });

  it('edge: stopping inside a section taller than the window, the page stays where the visitor left it', async () => {
    const site = openSite();
    await site.videoResult();
    const { preguntas } = site.window.layout;
    const moves = await scrollAndStop(site, preguntas.top - 300, preguntas.top + 100);
    expect([preguntas.height > site.window.height(), moves, site.window.y()]).toEqual([true, [], preguntas.top + 100]);
  });
});
