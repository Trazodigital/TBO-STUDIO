/**
 * Software-level test of REQ-0218 (docs/requirements/presentacion.md): El paso entre un _panel narrativo_ y el contiguo muestra el _fundido_.
 *
 * @sdoc[REQ-0218]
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
 * - "The fade" (glossary) is seen on the page as the mist over the video and the video's blur rising
 *   above 0 while the two panels' texts are both partly visible, and "the video sharp" as mist and
 *   blur back at 0; the browser's frames come every 16 ms.
 */
import { describe, expect, it } from 'vitest';
import { lookOf, openSite, panelsOf, restPoints, useProduct, type Site } from '../../support/product';

useProduct();

/** One wheel event, and the page sampled at every frame of the 1300 ms that follow. */
async function frames(site: Site, deltaY: number) {
  const samples: { mist: number; blurPx: number; opacities: number[] }[] = [];
  site.window.wheel(deltaY);
  for (let elapsed = 0; elapsed < 1300; elapsed += 16) {
    await site.window.wait(16);
    const tree = site.render();
    const { mist, blurPx } = lookOf(tree);
    samples.push({ mist, blurPx, opacities: panelsOf(tree).map((panel) => panel.opacity) });
  }
  return samples;
}

const between = (value: number | undefined) => value !== undefined && value > 0 && value < 1;

/** Whether the fade happened while one panel's text faded out and the other's in, and ended with the video sharp. */
function faded(samples: { mist: number; blurPx: number; opacities: number[] }[], from: number, to: number) {
  const last = samples.at(-1)!;
  return {
    fadeWhileCrossing: samples.some(
      (sample) =>
        sample.mist > 0 && sample.blurPx > 0 && between(sample.opacities[from]) && between(sample.opacities[to]),
    ),
    sharpAtTheEnd: [last.mist, last.blurPx, last.opacities[to]],
  };
}

describe('REQ-0218 — the move between a narrative panel and the next one shows the fade', () => {
  it('happy: from the first panel to the second, the fade happens while one text fades out and the other in, and ends with the video sharp', async () => {
    const site = openSite();
    await site.videoResult();
    expect(faded(await frames(site, 120), 0, 1)).toEqual({ fadeWhileCrossing: true, sharpAtTheEnd: [0, 0, 1] });
  });

  it('happy: from the second panel to the third, the same fade happens while one text fades out and the other in, and ends with the video sharp', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(restPoints(site.window)[1]!);
    await site.window.wait(200);
    expect(faded(await frames(site, 120), 1, 2)).toEqual({ fadeWhileCrossing: true, sharpAtTheEnd: [0, 0, 1] });
  });

  it('edge: from the second panel back to the first, the same fade happens and ends with the video sharp', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(restPoints(site.window)[1]!);
    await site.window.wait(200);
    expect(faded(await frames(site, -120), 1, 0)).toEqual({ fadeWhileCrossing: true, sharpAtTheEnd: [0, 0, 1] });
  });

  it('edge: from the third panel back to the second, the same fade happens and ends with the video sharp', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(restPoints(site.window)[2]!);
    await site.window.wait(200);
    expect(faded(await frames(site, -120), 2, 1)).toEqual({ fadeWhileCrossing: true, sharpAtTheEnd: [0, 0, 1] });
  });

  it('edge: from the third panel down to the inquiry, there is no fade', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(restPoints(site.window)[2]!);
    await site.window.wait(200);
    const looks: { mist: number; blurPx: number }[] = [];
    while (site.window.y() < site.window.layout.captura.top) {
      site.window.wheel(50);
      await site.window.wait(16);
      looks.push(lookOf(site.render()));
    }
    expect([looks.length > 0, looks.every((look) => look.mist === 0 && look.blurPx === 0)]).toEqual([true, true]);
  });
});
