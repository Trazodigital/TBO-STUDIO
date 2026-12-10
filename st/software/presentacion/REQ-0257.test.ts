/**
 * Software-level test of REQ-0257 (docs/requirements/presentacion.md): Todo elemento con aspecto de enlace tiene destino.
 *
 * @sdoc[REQ-0257]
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
 * - An element that looks like a link is a link element (or an element with the link role): the five
 *   of the navbar, the five of the menu, the four sections and two profiles of the footer, and the
 *   arrows of the second and third panels — 18 in all.
 * - A section is reached when the page moves to its top and moves the focus to it; a profile when
 *   the browser opens it in another tab.
 */
import { describe, expect, it } from 'vitest';
import {
  findAll,
  menuOf,
  navOf,
  openSite,
  panelsOf,
  partOf,
  pressNamed,
  restPoints,
  textOf,
  useProduct,
  type PageNode,
  type Site,
} from '../../support/product';

useProduct();

const PROFILES = ['https://github.com/Trazodigital', 'https://github.com/MFei8ht'];
const SECTIONS = ['inicio', 'captura', 'ventajas', 'preguntas'];

/** Where pressing a link led: a section the page moved to and focused, or a profile opened in a tab. */
function destination(site: Site, link: PageNode): string {
  const moves = site.window.moves.length;
  const tabs = site.window.tabs.length;
  const focused = site.window.focused.length;
  site.press(link);
  if (site.window.tabs.length > tabs) return site.window.tabs.at(-1)!;
  const section = site.window.focused.length > focused ? site.window.focused.at(-1)! : 'nowhere';
  const top = section === 'inicio' ? 0 : site.window.layout[section as 'captura']?.top;
  return site.window.moves.length > moves && site.window.moves.at(-1)!.top === top ? section : 'nowhere';
}

/** Every element that looks like a link, in each place it shows: the navbar, the menu, the panels and the footer. */
async function everyLink(site: Site): Promise<string[]> {
  const reached: string[] = [];
  const press = (scope: () => PageNode | undefined) => {
    const count = findAll([scope()!], (node) => node.type === 'a').length;
    for (let index = 0; index < count; index += 1) {
      const link = findAll([scope()!], (node) => node.type === 'a')[index]!;
      reached.push(destination(site, link));
    }
  };
  press(() => navOf(site.render()));
  press(() => partOf(site.render(), 'footer'));
  for (let index = 0; index < 5; index += 1) {
    pressNamed(site, navOf, 'MENU');
    const link = findAll([menuOf(site.render())!], (node) => node.type === 'a')[index]!;
    reached.push(destination(site, link));
  }
  for (const panel of [1, 2]) {
    site.window.drag(restPoints(site.window)[panel]!);
    await site.window.wait(1300);
    const shown = panelsOf(site.render()).find((each) => each.visible)!;
    press(() => shown.node);
  }
  return reached;
}

describe('REQ-0257 — every element that looks like a link has a destination', () => {
  it('happy: pressing each element that looks like a link leads to one of the four sections or one of the two GitHub profiles', async () => {
    const site = openSite();
    await site.videoResult();
    const reached = await everyLink(site);
    expect([reached.length, reached.filter((where) => !SECTIONS.includes(where) && !PROFILES.includes(where))]).toEqual(
      [18, []],
    );
  });

  it('edge: no link is empty or points only to #', () => {
    const site = openSite();
    pressNamed(site, navOf, 'MENU');
    const tree = site.render();
    const links = findAll(tree, (node) => node.type === 'a' || node.props.role === 'link');
    expect(
      links
        .filter((node) => node.type !== 'a' || ['', '#', 'undefined'].includes(String(node.props.href ?? '').trim()))
        .map((node) => textOf(node)),
    ).toEqual([]);
  });
});
