/**
 * Software-level test of REQ-0222 (docs/requirements/presentacion.md): El único botón del segundo y del tercer _panel narrativo_ es la flecha circular hacia abajo.
 *
 * @sdoc[REQ-0222]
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
 * - The arrow is a link styled as a round button (rounded-full) placed bottom right (absolute,
 *   bottom-8, right-8) holding lucide-react's ArrowDown icon and no text.
 */
import { describe, expect, it } from 'vitest';
import {
  classesOf,
  findAll,
  openSite,
  panelsOf,
  restPoints,
  textOf,
  useProduct,
  type Site,
} from '../../support/product';

useProduct();

/** The controls the shown panel holds. */
async function controlsOnPanel(site: Site, panel: number) {
  site.window.drag(restPoints(site.window)[panel - 1]!);
  await site.window.wait(200);
  const shown = panelsOf(site.render()).find((each) => each.visible);
  return findAll([shown!.node], (node) => ['a', 'button', 'input', 'select', 'textarea'].includes(node.type));
}

describe('REQ-0222 — the only button of the second and third narrative panels is the round down arrow', () => {
  it('happy: the second or third panel shows a single round button with a down arrow, bottom right', async () => {
    const site = openSite();
    await site.videoResult();
    const looks = [];
    for (const panel of [2, 3]) {
      const controls = await controlsOnPanel(site, panel);
      looks.push({
        count: controls.length,
        round: controls.every((control) => classesOf(control).includes('rounded-full')),
        bottomRight: controls.every((control) =>
          ['absolute', 'bottom-8', 'right-8'].every((name) => classesOf(control).includes(name)),
        ),
        arrowDown: controls.every(
          (control) =>
            findAll([control], (node) => node.type === 'svg' && classesOf(node).includes('lucide-arrow-down'))
              .length === 1,
        ),
        text: controls.map((control) => textOf(control)),
      });
    }
    const one = { count: 1, round: true, bottomRight: true, arrowDown: true, text: [''] };
    expect(looks).toEqual([one, one]);
  });

  it('edge: the first panel holds no button', async () => {
    const site = openSite();
    await site.videoResult();
    expect(await controlsOnPanel(site, 1)).toEqual([]);
  });
});
