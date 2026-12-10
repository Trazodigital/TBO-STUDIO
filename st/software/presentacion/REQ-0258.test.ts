/**
 * Software-level test of REQ-0258 (docs/requirements/presentacion.md): Un enlace de GitHub conserva la consulta abierta.
 *
 * @sdoc[REQ-0258]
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
 * - The browser opens a link with target _blank in another tab and leaves the site's tab as it was;
 *   with rel "noopener noreferrer" (the architecture's ask, threat capture T) the opened page cannot
 *   reach the site's tab.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, useProduct, type Site } from '../../support/product';

useProduct();

const profiles = (site: Site) =>
  findAll(
    [partOf(site.render(), 'footer')],
    (node) => node.type === 'a' && String(node.props.href).startsWith('https://github.com/'),
  );

describe('REQ-0258 — a GitHub link keeps the inquiry open', () => {
  it('happy: with the footer in view, pressing a GitHub link opens the profile in another tab', () => {
    const site = openSite();
    site.window.key('End');
    const links = profiles(site);
    links.forEach((link) => site.press(link));
    expect([site.window.tabs, site.window.left, links.map((link) => [link.props.target, link.props.rel])]).toEqual([
      ['https://github.com/Trazodigital', 'https://github.com/MFei8ht'],
      [],
      [
        ['_blank', 'noopener noreferrer'],
        ['_blank', 'noopener noreferrer'],
      ],
    ]);
  });

  it("error: with the inquiry half done, pressing a GitHub link and coming back to the site's tab keeps the data and the step", async () => {
    const site = openSite();
    await site.visitor.fillContact();
    await site.visitor.type('email', 'ana@');
    const inquiry = site.controller.getState();
    site.window.key('End');
    profiles(site).forEach((link) => site.press(link));
    expect([site.window.left, site.controller.getState()]).toEqual([[], inquiry]);
  });
});
