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
 * - "An image or icon of the presentation not loading" holds by construction when the presentation
 *   loads none of its own: the browser gets the page document (index.html, the document Vite serves
 *   and builds from), whose only resource is the bundle's entry, and the bundle renders the page,
 *   whose only address the browser loads is the background video's. An address the browser loads is
 *   a src, srcSet or poster of any element, the data of an object, the href of a link, an SVG image
 *   or use outside the page itself, or a url() in a style or a class; the page is sampled through
 *   the panels, the menu, every question of the FAQ and the whole inquiry, with each video script.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  findAll,
  menuOf,
  navOf,
  openSite,
  partOf,
  pressNamed,
  settled,
  useProduct,
  webhookPosts,
  type PageNode,
  type Site,
  type VideoScript,
} from '../support/product';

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

/** Every address an element of the page makes the browser load (see the assumptions above). */
function addresses(tree: readonly (PageNode | string)[]): string[] {
  return findAll(tree, () => true).flatMap(({ type, props }) => {
    const own = ['src', 'srcSet', 'poster'].map((name) => props[name]);
    const data = type === 'object' ? [props.data] : [];
    const hrefs = ['link', 'image', 'use', 'feImage'].includes(type)
      ? [props.href, props.xlinkHref].filter((href) => typeof href !== 'string' || !href.startsWith('#'))
      : [];
    const styled = `${JSON.stringify(props.style ?? {})} ${String(props.className ?? '')}`;
    const urls = [...styled.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1]);
    return [...own, ...data, ...hrefs, ...urls].filter((value): value is string => typeof value === 'string');
  });
}

/** The visitor going through the presentation and the whole inquiry; every address the page loaded on the way. */
async function loaded(video: VideoScript): Promise<{ site: Site; addresses: Set<string>; icons: number }> {
  const site = openSite({ video });
  await site.videoResult();
  const seen = new Set<string>();
  let icons = 0;
  const look = () => {
    const tree = site.render();
    addresses(tree).forEach((address) => seen.add(address));
    icons = Math.max(icons, findAll(tree, (node) => node.type === 'svg').length);
  };
  look();
  for (const delta of [120, 120]) {
    site.window.wheel(delta);
    await site.window.wait(1300);
    look();
  }
  pressNamed(site, navOf, 'MENU');
  look();
  pressNamed(site, menuOf, 'Cerrar');
  for (const question of findAll([partOf(site.render(), 'preguntas')], (node) => node.type === 'button')) {
    site.press(question);
    look();
  }
  await site.visitor.captureAll();
  look();
  await site.visitor.review();
  look();
  await site.visitor.submit();
  await settled(site);
  look();
  return { site, addresses: seen, icons };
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

  it('error: with an image or icon of the presentation not loading, the visitor can confirm the brief, since the presentation loads none of its own: its one resource besides the bundle is the background video, the case above', async () => {
    const document = readFileSync(resolve('index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const documentLoads = [...document.matchAll(/\b(?:src|href|srcset|poster|data)="([^"]*)"/g)].map(
      (match) => match[1],
    );
    const runs = [];
    for (const video of ['plays', 'unavailable', 'blocked'] as const) {
      const { site, addresses: pageLoads, icons } = await loaded(video);
      const [player] = findAll(site.render(), (node) => node.type === 'video');
      runs.push({
        pageLoads: [...pageLoads],
        theVideo: [String(player?.props.src)],
        inlineIcons: icons > 0,
        confirmed: site.page().includes('data-outcome="accepted"') && webhookPosts(site).length === 1,
      });
    }
    expect(documentLoads).toEqual(['/src/main.tsx']);
    expect(runs.map((run) => [run.pageLoads, run.inlineIcons, run.confirmed])).toEqual(
      runs.map((run) => [run.theVideo, true, true]),
    );
  });
});
