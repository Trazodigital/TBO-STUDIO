/**
 * End-to-end test of REQ-0209 (docs/requirements/sistema.md): El fallo de un recurso de la _presentación de TBO_ no impide iniciar ni completar la consulta.
 *
 * @sdoc[REQ-0209]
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
 * - The presentation's one resource that can fail at runtime is the background video (the icons and
 *   styles are bundled with the page): it does not load, or the browser does not let it play.
 *   "Confirm the brief" is the send accepted by the commercial destination, with the same nine
 *   fields delivered.
 */
import { describe, expect, it } from 'vitest';
import { openSite, settled, useProduct, webhookPosts, type VideoScript } from '../support/product';

useProduct();

/** The visitor completes the inquiry and confirms the brief: what they end with and what reached TBO. */
async function complete(video: VideoScript) {
  const site = openSite({ video });
  await site.videoResult();
  await site.visitor.captureAll();
  await site.visitor.review();
  await site.visitor.submit();
  const state = await settled(site);
  const delivered = webhookPosts(site).map((post) => {
    const { name, phone, company, email, projectType, budget, timeline, industry, message } = JSON.parse(
      post.body,
    ) as Record<string, string>;
    return { name, phone, company, email, projectType, budget, timeline, industry, message };
  });
  return {
    mode: state.mode,
    values: state.values,
    delivered,
    outcome: site.page().includes('data-outcome="accepted"'),
  };
}

describe('REQ-0209 — a failing presentation resource does not keep the visitor from starting or completing the inquiry', () => {
  it('happy: with every presentation resource available, the visitor completing the inquiry can confirm the brief', async () => {
    const done = await complete('plays');
    expect([done.mode, done.outcome, done.delivered.length]).toEqual(['accepted', true, 1]);
  });

  it('error: with a presentation resource not loading, the visitor completing the inquiry can confirm the brief as with it available', async () => {
    const available = await complete('plays');
    const unavailable = await complete('unavailable');
    const blocked = await complete('blocked');
    expect([unavailable, blocked]).toEqual([available, available]);
  });
});
