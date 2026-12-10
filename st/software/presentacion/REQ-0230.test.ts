/**
 * Software-level test of REQ-0230 (docs/requirements/presentacion.md): Un cambio de la preferencia de _movimiento reducido_ se aplica con la página abierta.
 *
 * @sdoc[REQ-0230]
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
 * - "Without reloading" is the same page load going on: the same landing controller, the preference
 *   read once (one matchMedia query) and its change followed; "the animations" are the elements of
 *   the page carrying one.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, useProduct, type PageNode, type Site } from '../../support/product';

useProduct();

const animations = (site: Site) =>
  findAll(
    site.render(),
    (node: PageNode) => (node.props.style as { animation?: string } | undefined)?.animation !== undefined,
  ).length;

describe('REQ-0230 — a change of the reduced-motion preference applies with the page open', () => {
  it('happy: with the page animated, turning reduced motion on pauses the video and stops the animations without reloading the page', async () => {
    const site = openSite({ reducedMotion: false });
    await site.videoResult();
    const before = { animations: animations(site), controller: site.landing };
    site.motion.change(true);
    expect([before.animations > 0, site.video.calls, animations(site), site.landing === before.controller]).toEqual([
      true,
      ['play', 'pause'],
      0,
      true,
    ]);
  });

  it('edge: with the page in reduced motion, turning it off plays the video and brings back the animations without reloading the page', () => {
    const site = openSite({ reducedMotion: true });
    const before = animations(site);
    site.motion.change(false);
    expect([before, site.video.calls, animations(site) > 0, site.motion.queries.length]).toEqual([
      0,
      ['pause', 'play'],
      true,
      1,
    ]);
  });

  it('error: with data typed in the inquiry, a change of the preference keeps the data and the step', async () => {
    const site = openSite({ reducedMotion: false });
    await site.videoResult();
    await site.visitor.fillContact();
    await site.visitor.type('email', 'ana@');
    const inquiry = site.controller.getState();
    site.motion.change(true);
    const reduced = site.controller.getState();
    site.motion.change(false);
    expect([reduced, site.controller.getState(), inquiry.step, inquiry.values.email]).toEqual([
      inquiry,
      inquiry,
      'email',
      'ana@',
    ]);
  });
});
