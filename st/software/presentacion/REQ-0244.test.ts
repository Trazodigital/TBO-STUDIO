/**
 * Software-level test of REQ-0244 (docs/requirements/presentacion.md): Usar la _presentación de TBO_ no altera la consulta en curso.
 *
 * @sdoc[REQ-0244]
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
 * - Going through the presentation is st/support/product.ts, tour: the panels by wheel, the page by
 *   keys, every link of the navbar, the menu and the footer, the menu closed by Cerrar and Escape,
 *   every FAQ question and a panel's arrow.
 */
import { describe, expect, it } from 'vitest';
import { leadCalls, openSite, tour, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0244 — using the presentation does not alter the inquiry in progress', () => {
  it('happy: with data typed in the inquiry, navigating, opening and closing the menu and opening questions keeps the data and the step', async () => {
    const site = openSite();
    await site.videoResult();
    await site.visitor.fillContact();
    await site.visitor.type('email', 'ana@example');
    const inquiry = site.controller.getState();
    await tour(site);
    expect(site.controller.getState()).toEqual(inquiry);
  });

  it('edge: with a voice session active, navigating, opening and closing the menu and opening questions keeps the session active', async () => {
    const site = openSite();
    await site.videoResult();
    const session = await site.startVoice();
    await tour(site);
    expect([site.controller.getState().mode, session.closed, site.live.sessions.length]).toEqual([
      'voice-active',
      false,
      1,
    ]);
  });

  it('error: with the brief not confirmed, navigating, opening and closing the menu and opening questions sends no request', async () => {
    const site = openSite();
    await site.videoResult();
    await site.visitor.captureAll();
    await site.visitor.review();
    await tour(site);
    expect([site.controller.getState().mode, leadCalls(site), webhookPosts(site)]).toEqual(['review', [], []]);
  });
});
