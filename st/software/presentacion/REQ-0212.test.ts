/**
 * Software-level test of REQ-0212 (docs/requirements/presentacion.md): El _visitante_ llega a la _sección de consulta_ desde la _presentación de TBO_ por el medio que elija.
 *
 * @sdoc[REQ-0212]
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
 * - "Reaches the inquiry" is #captura filling the window; "can type in its first field" is the first
 *   control of the section being the name input, in the keyboard's tab order, and what is typed
 *   reaching it.
 * - Using only the keyboard, the visitor reaches the inquiry by Tab and Enter on the navbar's
 *   FORMULARIO & VOZ (a link's keyboard activation is its click); what is typed reaches the field
 *   through the controller, as the field's onChange does (it/support/world.ts).
 */
import { describe, expect, it } from 'vitest';
import { findAll, navOf, openSite, partOf, pressNamed, useProduct, type Site } from '../../support/product';

useProduct();

/** The visitor scrolling down with the wheel, one gesture after the other, until the inquiry fills the window. */
async function wheelDown(site: Site): Promise<number> {
  let events = 0;
  while (site.window.share('captura') < site.window.height() && events < 100) {
    site.window.wheel(120);
    events += 1;
    await site.window.wait(200);
  }
  await site.window.wait(1300);
  return events;
}

describe('REQ-0212 — the visitor reaches the inquiry from the presentation by the means they choose', () => {
  it('happy: from the first panel, scrolling down reaches the inquiry', async () => {
    const site = openSite();
    await site.videoResult();
    const events = await wheelDown(site);
    expect([site.window.share('captura'), events < 100]).toEqual([site.window.height(), true]);
  });

  it('edge: using only the keyboard reaches the inquiry and the visitor can type in its first field', async () => {
    const site = openSite();
    await site.videoResult();
    const { prevented } = pressNamed(site, navOf, 'FORMULARIO & VOZ'); // Enter on the focused link
    const [first] = findAll([partOf(site.render(), 'captura')], (node) =>
      ['input', 'textarea', 'select', 'button'].includes(node.type),
    );
    await site.visitor.type('name', 'Ana');
    expect([
      prevented,
      site.window.share('captura'),
      site.window.focused,
      first?.type,
      first?.props.name,
      first?.props.type ?? 'text',
      first?.props.tabIndex === undefined && first?.props.disabled !== true,
      site.controller.getState().values.name,
    ]).toEqual([true, site.window.height(), ['captura'], 'input', 'name', 'text', true, 'Ana']);
  });

  it('error: with the background video not loading, scrolling down reaches the inquiry', async () => {
    const site = openSite({ video: 'unavailable' });
    await site.videoResult();
    const events = await wheelDown(site);
    expect([site.window.share('captura'), events < 100]).toEqual([site.window.height(), true]);
  });
});
