/**
 * Software-level test of REQ-0215 (docs/requirements/presentacion.md): Cada _panel narrativo_ muestra su texto aprobado.
 *
 * @sdoc[REQ-0215]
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
 * - The glossary marks are not part of the literal texts (docs/requirements/presentacion.md):
 *   "_Captura_ leads en tiempo real" reads "Captura leads en tiempo real".
 * - A panel is shown when it is the visible one at full opacity; the visitor moves one panel on with
 *   one wheel gesture.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, panelsOf, textOf, useProduct, type Site } from '../../support/product';

useProduct();

/** The texts of the panel shown now. */
function shownTexts(site: Site): string[] {
  const shown = panelsOf(site.render()).filter((panel) => panel.visible && panel.opacity === 1);
  return shown.flatMap((panel) => findAll([panel.node], (node) => ['h2', 'p'].includes(node.type)).map(textOf));
}

/** One wheel gesture down, and its glide to the next panel. */
async function nextPanel(site: Site): Promise<void> {
  site.window.wheel(120);
  await site.window.wait(1300);
}

describe('REQ-0215 — each narrative panel shows its approved text', () => {
  it('happy: the first panel says TBO STUDIO and Captura leads en tiempo real', async () => {
    const site = openSite();
    await site.videoResult();
    expect(shownTexts(site)).toEqual(['TBO STUDIO', 'Captura leads en tiempo real']);
  });

  it('happy: one panel on from the first, it says ESTA WEB AHORA ESCUCHA.', async () => {
    const site = openSite();
    await site.videoResult();
    await nextPanel(site);
    expect(shownTexts(site)).toEqual(['ESTA WEB AHORA ESCUCHA.']);
  });

  it('happy: one panel on from the second, it says LA VOZ DEL FUTURO, TRABAJANDO HOY.', async () => {
    const site = openSite();
    await site.videoResult();
    await nextPanel(site);
    await nextPanel(site);
    expect(shownTexts(site)).toEqual(['LA VOZ DEL FUTURO, TRABAJANDO HOY.']);
  });
});
