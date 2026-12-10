/**
 * Software-level test of REQ-0245 (docs/requirements/presentacion.md): Recorrer la _presentación de TBO_ no llama a los servicios de la consulta.
 *
 * @sdoc[REQ-0245]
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
 * - Going through the presentation is st/support/product.ts, tour. A request to token-issuer or
 *   lead-submitter is any request of the browser to the site's functions (/api/voice-token,
 *   /api/lead): none is made at all.
 */
import { describe, expect, it } from 'vitest';
import { openSite, tour, useProduct } from '../../support/product';

useProduct();

describe('REQ-0245 — going through the presentation calls none of the inquiry services', () => {
  it('happy: on a freshly opened page, going through it all without the microphone or confirming makes no request to token-issuer or lead-submitter', async () => {
    const site = openSite();
    await site.videoResult();
    await tour(site);
    expect([site.network.calls, site.outside.gemini.calls, site.outside.webhook.calls]).toEqual([[], [], []]);
  });

  it('error: on a freshly opened page whose background video does not load, there is no request to token-issuer or lead-submitter either', async () => {
    const site = openSite({ video: 'unavailable' });
    await site.videoResult();
    await tour(site);
    expect([site.network.calls, site.outside.gemini.calls, site.outside.webhook.calls]).toEqual([[], [], []]);
  });
});
