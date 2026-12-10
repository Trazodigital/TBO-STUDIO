/**
 * Software-level test of REQ-0241 (docs/requirements/presentacion.md): La página no se desplaza mientras el menú está abierto.
 *
 * @sdoc[REQ-0241]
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
 * - While the menu is open the page sets the root element's overflow to hidden, which keeps the
 *   browser from scrolling the page by wheel, touch, keys or scrollbar (the scripted window does the
 *   same); the page itself glides nothing meanwhile. It is checked on a narrative panel and on
 *   advantages.
 */
import { describe, expect, it } from 'vitest';
import { menuOf, navOf, openSite, pressNamed, restPoints, useProduct, type Site } from '../../support/product';

useProduct();

/** Wheel, swipe and the scrolling keys while the menu is open; where the page is after each. */
async function tryToScroll(site: Site): Promise<number[]> {
  const positions: number[] = [];
  const steps = [
    () => site.window.wheel(120),
    () => site.window.swipe(120),
    () => site.window.key('PageDown'),
    () => site.window.key('ArrowDown'),
    () => site.window.key(' '),
    () => site.window.key('End'),
  ];
  for (const step of steps) {
    step();
    await site.window.wait(1300);
    positions.push(site.window.y());
  }
  return positions;
}

describe('REQ-0241 — the page does not scroll while the menu is open', () => {
  it('happy: with the menu open, the wheel, a swipe or the scrolling keys do not move the page behind it', async () => {
    const site = openSite();
    await site.videoResult();
    const held = [];
    for (const at of [restPoints(site.window)[1]!, site.window.layout.ventajas.top + 50]) {
      site.window.drag(at);
      await site.window.wait(1300);
      const y = site.window.y();
      pressNamed(site, navOf, 'MENU');
      held.push({ positions: await tryToScroll(site), y, overflow: site.window.overflow() });
      pressNamed(site, menuOf, 'Cerrar');
    }
    expect(held.map(({ positions, y, overflow }) => [positions.every((position) => position === y), overflow])).toEqual(
      [
        [true, 'hidden'],
        [true, 'hidden'],
      ],
    );
  });

  it('edge: once the menu is closed by any means, the page scrolls again', async () => {
    const site = openSite();
    await site.videoResult();
    const scrolls = [];
    const closers = [
      () => pressNamed(site, menuOf, 'Cerrar'),
      () => site.window.key('Escape'),
      () => pressNamed(site, menuOf, 'PREGUNTAS'),
    ];
    for (const close of closers) {
      site.window.drag(site.window.layout.ventajas.top + 50);
      await site.window.wait(1300);
      pressNamed(site, navOf, 'MENU');
      close();
      await site.window.wait(1300);
      const before = site.window.y();
      site.window.wheel(-40);
      scrolls.push([site.window.overflow(), menuOf(site.render()) === undefined, site.window.y() - before]);
    }
    expect(scrolls).toEqual([
      ['', true, -40],
      ['', true, -40],
      ['', true, -40],
    ]);
  });
});
