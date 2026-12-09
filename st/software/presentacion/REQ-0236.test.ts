/**
 * Software-level test of REQ-0236 (docs/requirements/presentacion.md): Desde 1024 px la navbar muestra los enlaces de sección y MENU.
 *
 * @sdoc[REQ-0236]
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
 * - What a window of a given width shows is read from the Tailwind classes, as Tailwind 3 defines
 *   them (tailwind.config.js keeps the default screens: lg is 1024 px) — st/support/product.ts,
 *   displayed.
 */
import { describe, expect, it } from 'vitest';
import { displayed, findAll, navOf, openSite, textOf, useProduct } from '../../support/product';

useProduct();

describe('REQ-0236 — from 1024 px the navbar shows the section links and MENU', () => {
  it('happy: in a window of 1024 px or more, the navbar shows only TBO STUDIO, INICIO, FORMULARIO & VOZ, VENTAJAS, PREGUNTAS and MENU', () => {
    const site = openSite();
    const shown = [1024, 1440].map((width) =>
      findAll(displayed([navOf(site.render())], width), (node) => ['a', 'button'].includes(node.type)).map(
        (node) => textOf(node).trim() || String(node.props['aria-label']),
      ),
    );
    const approved = ['TBO STUDIO', 'INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS', 'MENU'];
    expect(shown).toEqual([approved, approved]);
  });

  it('edge: in a window of 1024 px or more, NEWS does not appear', () => {
    const site = openSite();
    expect([textOf(displayed(site.render(), 1024)[0]!).includes('NEWS'), site.html().includes('NEWS')]).toEqual([
      false,
      false,
    ]);
  });
});
