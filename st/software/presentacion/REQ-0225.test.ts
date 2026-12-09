/**
 * Software-level test of REQ-0225 (docs/requirements/presentacion.md): El footer siempre se puede alcanzar y leer completo.
 *
 * @sdoc[REQ-0225]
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
 * - "Read whole" is every line of the footer having been inside the window; the footer is 400 px
 *   high, and 1600 px in a 1000 px window for the edge case (test data); the visitor has stopped
 *   once 200 ms pass without scrolling.
 */
import { describe, expect, it } from 'vitest';
import { bottomOf, openSite, stack, useProduct } from '../../support/product';

useProduct();

describe('REQ-0225 — the footer can always be reached and read whole', () => {
  it('happy: going down to the end and stopping, the footer stays in view and the page does not go back to the section before', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.preguntas.top);
    await site.window.wait(200);
    const before = site.window.moves.length;
    while (site.window.y() < bottomOf(site.window)) {
      site.window.wheel(100);
      await site.window.wait(16);
    }
    await site.window.wait(400);
    expect([site.window.moves.slice(before), site.window.share('footer'), site.window.y()]).toEqual([
      [],
      site.window.layout.footer.height,
      bottomOf(site.window),
    ]);
  });

  it('edge: with a footer taller than the window, the visitor reads it from start to end', async () => {
    const layout = stack({ inicio: 3800, captura: 1400, ventajas: 900, preguntas: 1100, footer: 1600 });
    const site = openSite({ layout });
    await site.videoResult();
    const { footer } = site.window.layout;
    site.window.drag(footer.top - 200);
    await site.window.wait(200);
    const before = site.window.moves.length;
    let read = { from: Infinity, to: -Infinity };
    while (site.window.y() < bottomOf(site.window)) {
      site.window.wheel(100);
      await site.window.wait(200); // stops after each step
      const y = site.window.y();
      if (site.window.share('footer') > 0) {
        read = { from: Math.min(read.from, Math.max(y, footer.top)), to: Math.max(read.to, y + site.window.height()) };
      }
    }
    expect([site.window.moves.slice(before), read]).toEqual([[], { from: footer.top, to: footer.top + footer.height }]);
  });
});
