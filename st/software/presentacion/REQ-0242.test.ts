/**
 * Software-level test of REQ-0242 (docs/requirements/presentacion.md): Cerrar y Escape cierran el menú en la misma posición de la página.
 *
 * @sdoc[REQ-0242]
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
 * - Escape is a key press on the page's document, where the open menu listens for it
 *   (SiteNavigation's effect, which openSite runs).
 */
import { describe, expect, it } from 'vitest';
import { menuOf, navOf, openSite, pressNamed, useProduct } from '../../support/product';

useProduct();

describe('REQ-0242 — Cerrar and Escape close the menu at the same position of the page', () => {
  it('happy: with the menu open, pressing Cerrar or the Escape key closes the menu and the page is where it was when it opened', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.preguntas.top + 30);
    await site.window.wait(1300);
    const at = site.window.y();
    const closed = [];
    for (const close of [() => pressNamed(site, menuOf, 'Cerrar'), () => site.window.key('Escape')]) {
      pressNamed(site, navOf, 'MENU');
      const opened = menuOf(site.render()) !== undefined;
      close();
      await site.window.wait(1300);
      closed.push([opened, menuOf(site.render()) === undefined, site.landing.getState().menuOpen, site.window.y()]);
    }
    expect(closed).toEqual([
      [true, true, false, at],
      [true, true, false, at],
    ]);
  });

  it('edge: with the menu closed, pressing Escape neither moves the page nor opens the menu', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.preguntas.top + 30);
    await site.window.wait(1300);
    const at = site.window.y();
    const moves = site.window.moves.length;
    site.window.key('Escape');
    await site.window.wait(1300);
    expect([
      site.window.y(),
      site.window.moves.length,
      menuOf(site.render()),
      site.landing.getState().menuOpen,
    ]).toEqual([at, moves, undefined, false]);
  });
});
