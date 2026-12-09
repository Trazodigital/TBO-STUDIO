/**
 * Software-level test of REQ-0217 (docs/requirements/presentacion.md): Sin video de fondo, la página conserva todo su contenido sobre el fondo #0D1722.
 *
 * @sdoc[REQ-0217]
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
 * - "Every text, link and field available" is the page showing, with the video failed, exactly the
 *   texts, links, fields and markup it shows with the video playing, and the inquiry answering the
 *   visitor.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, textOf, useProduct, type PageNode, type VideoScript } from '../../support/product';

useProduct();

/** Every text, link and field of the page, and the page's background. */
async function content(video: VideoScript) {
  const site = openSite({ video });
  await site.videoResult();
  const tree = site.render();
  const [main] = tree as PageNode[];
  const [backdrop] = main!.children as PageNode[]; // the video's own backdrop, behind the video
  const backgrounds = [main!, backdrop!].map(
    (node) => (node.props.style as { backgroundColor?: string } | undefined)?.backgroundColor,
  );
  const view = {
    background: (main?.props.style as { backgroundColor?: string }).backgroundColor,
    backgrounds,
    texts: textOf(main!),
    links: findAll(tree, (node) => node.type === 'a').map((node) => node.props.href),
    fields: findAll(tree, (node) => ['input', 'textarea', 'select'].includes(node.type)).map((node) => node.props.name),
    html: site.html(),
  };
  return { site, view };
}

describe('REQ-0217 — without the background video the page keeps all its content over #0D1722', () => {
  it('happy: with a video that does not load, the background is #0D1722 and every text, link and field is there', async () => {
    const playing = (await content('plays')).view;
    const { site, view: failed } = await content('unavailable');
    await site.visitor.fillContact();
    expect([failed.background, failed.backgrounds, failed, site.controller.getState().step]).toEqual([
      '#0D1722',
      ['#0D1722', '#0D1722'],
      playing,
      'email',
    ]);
  });

  it('error: in a browser that does not let the video play, the background is #0D1722 and every text, link and field is there', async () => {
    const playing = (await content('plays')).view;
    const { site, view: blocked } = await content('blocked');
    await site.visitor.fillContact();
    expect([blocked.background, blocked.backgrounds, blocked, site.controller.getState().step]).toEqual([
      '#0D1722',
      ['#0D1722', '#0D1722'],
      playing,
      'email',
    ]);
  });
});
