/**
 * Software-level test of REQ-0221 (docs/requirements/presentacion.md): El teclado y la barra de desplazamiento permiten recorrer la página completa.
 *
 * @sdoc[REQ-0221]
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
 * - The scrolling keys are PageDown and Space, which the browser scrolls by 87.5 % of the window
 *   when the page does not prevent them (st/support/product.ts).
 */
import { describe, expect, it } from 'vitest';
import { bottomOf, openSite, useProduct } from '../../support/product';

useProduct();

const PARTS = ['inicio', 'captura', 'ventajas', 'preguntas', 'footer'] as const;

describe('REQ-0221 — the keyboard and the scrollbar go through the whole page', () => {
  it('happy: moving on with the scrolling keys reaches the footer through every section', async () => {
    const site = openSite();
    await site.videoResult();
    const seen = new Set<string>();
    const prevented: boolean[] = [];
    for (let presses = 0; presses < 40 && site.window.y() < bottomOf(site.window); presses += 1) {
      prevented.push(site.window.key(presses % 2 === 0 ? 'PageDown' : ' '));
      await site.window.wait(200);
      PARTS.filter((part) => site.window.share(part) > 0).forEach((part) => seen.add(part));
    }
    const { footer } = site.window.layout;
    expect([prevented.includes(true), [...seen], site.window.share('footer')]).toEqual([
      false,
      [...PARTS],
      footer.height,
    ]);
  });

  it('edge: dragging the scrollbar to the end shows the footer', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(bottomOf(site.window));
    await site.window.wait(200);
    expect([site.window.y(), site.window.share('footer')]).toEqual([
      bottomOf(site.window),
      site.window.layout.footer.height,
    ]);
  });
});
