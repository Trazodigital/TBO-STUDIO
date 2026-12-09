/**
 * Software-level test of REQ-0219 (docs/requirements/presentacion.md): Un gesto de rueda o un deslizamiento en un _panel narrativo_ cambia un solo panel.
 *
 * @sdoc[REQ-0219]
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
 * - A panel is centred when the page rests exactly on its rest point (D18) with that panel shown;
 *   the page is opened on a panel by the scrollbar, which the page never intercepts.
 * - A trackpad's inertia is one gesture of 120 wheel events 16 ms apart with a decaying movement
 *   (test data); a swipe is a 120 px drag in 10 px steps.
 * - For the last case the inquiry fits in the window (st/support/product.ts, FITTING), so that the
 *   automatic centring has a section to centre once the visitor stops.
 */
import { describe, expect, it } from 'vitest';
import { FITTING, openSite, panelsOf, restPoints, useProduct, type Site } from '../../support/product';

useProduct();

/** The panel shown, and whether the page rests exactly on its rest point (centred). */
function centred(site: Site) {
  const shown = panelsOf(site.render()).filter((panel) => panel.visible && panel.opacity === 1);
  return { panel: shown.map((panel) => panel.index + 1), y: site.window.y() };
}

/** A page opened and left, by the scrollbar, on panel `panel` (1 to 3). */
async function onPanel(panel: number, layout = FITTING) {
  const site = openSite({ layout });
  await site.videoResult();
  site.window.drag(restPoints(site.window)[panel - 1]!);
  await site.window.wait(200);
  return site;
}

describe('REQ-0219 — a wheel gesture or a swipe on a narrative panel changes a single panel', () => {
  it('happy: on the first panel, a wheel gesture or a swipe down centres the second', async () => {
    const wheel = await onPanel(1);
    wheel.window.wheel(120);
    await wheel.window.wait(1300);
    const byWheel = centred(wheel);
    const swipe = await onPanel(1);
    swipe.window.swipe(120);
    await swipe.window.wait(1300);
    const second = { panel: [2], y: restPoints(wheel.window)[1] };
    expect([byWheel, centred(swipe)]).toEqual([second, second]);
  });

  it('happy: on the third panel, a wheel gesture or a swipe up centres the second', async () => {
    const wheel = await onPanel(3);
    wheel.window.wheel(-120);
    await wheel.window.wait(1300);
    const byWheel = centred(wheel);
    const swipe = await onPanel(3);
    swipe.window.swipe(-120);
    await swipe.window.wait(1300);
    const second = { panel: [2], y: restPoints(wheel.window)[1] };
    expect([byWheel, centred(swipe)]).toEqual([second, second]);
  });

  it('edge: on the first panel, one trackpad gesture still sending inertia centres the second, not the third', async () => {
    const site = await onPanel(1);
    for (let event = 0; event < 120; event += 1) {
      site.window.wheel(Math.max(1, Math.round(120 * 0.96 ** event))); // one gesture, its tail every 16 ms
      await site.window.wait(16);
    }
    await site.window.wait(1300);
    expect(centred(site)).toEqual({ panel: [2], y: restPoints(site.window)[1] });
  });

  it('edge: on the third panel, a gesture down scrolls the page natively towards the inquiry and, once it stops, the automatic centring applies', async () => {
    const site = await onPanel(3);
    const prevented: boolean[] = [];
    const steps: number[] = [];
    for (let event = 0; event < 6; event += 1) {
      const before = site.window.y();
      prevented.push(site.window.wheel(120));
      steps.push(site.window.y() - before);
      await site.window.wait(16);
    }
    const moves = site.window.moves.length;
    await site.window.wait(200);
    const { captura } = site.window.layout;
    expect([prevented.includes(true), steps, site.window.moves.slice(moves)]).toEqual([
      false,
      [120, 120, 120, 120, 120, 120],
      [{ top: captura.top - (site.window.height() - captura.height) / 2, behavior: 'smooth' }],
    ]);
  });
});
