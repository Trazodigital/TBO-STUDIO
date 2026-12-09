/**
 * Software-level test of REQ-0243 (docs/requirements/presentacion.md): Elegir una sección en el menú lo cierra y lleva a ella.
 *
 * @sdoc[REQ-0243]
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
 */
import { describe, expect, it } from 'vitest';
import { menuOf, navOf, openSite, pressNamed, useProduct } from '../../support/product';

useProduct();

describe('REQ-0243 — choosing a section in the menu closes it and leads there', () => {
  it('happy: with the menu open, choosing a section closes the menu and scrolls the page to that section', async () => {
    const site = openSite();
    await site.videoResult();
    pressNamed(site, navOf, 'MENU');
    pressNamed(site, menuOf, 'VENTAJAS');
    await site.window.wait(1300);
    expect([menuOf(site.render()), site.window.overflow(), site.window.moves.at(-1), site.window.focused]).toEqual([
      undefined,
      '',
      { top: site.window.layout.ventajas.top, behavior: 'smooth' },
      ['ventajas'],
    ]);
  });

  it('edge: with the menu opened from the section it then chooses, the menu closes and the section stays in view', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.captura.top + 100);
    await site.window.wait(1300);
    pressNamed(site, navOf, 'MENU');
    pressNamed(site, menuOf, 'FORMULARIO & VOZ');
    await site.window.wait(1300);
    expect([menuOf(site.render()), site.window.overflow(), site.window.share('captura')]).toEqual([
      undefined,
      '',
      site.window.height(),
    ]);
  });
});
