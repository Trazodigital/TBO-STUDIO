/**
 * Software-level test of REQ-0212 (docs/requirements/presentacion.md): El _visitante_ llega a la _sección de consulta_ desde la _presentación de TBO_ por el medio que elija.
 *
 * @sdoc[REQ-0212]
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
 * - "Reaches the inquiry" is #captura filling the window; "can type in its first field" is the first
 *   control of the section being the name input, in the keyboard's tab order, and what is typed
 *   reaching it.
 * - Using only the keyboard, the visitor reaches the inquiry by Tab and Enter on the navbar's
 *   FORMULARIO & VOZ (a link's keyboard activation is its click); what is typed reaches the field
 *   through the controller, as the field's onChange does (it/support/world.ts).
 * - Using only the scrolling keys, the visitor presses PageDown while a whole press still ends above
 *   the inquiry, then ArrowDown until the inquiry fills the window. The browser scrolls by these keys
 *   without moving the focus, so it stays where the page load left it, on the document; Tab from there
 *   goes through the page's tab order from its start (no click or fragment moved the browser's
 *   starting point). That order is the displayed links with an address and the enabled buttons and
 *   fields with no negative tabIndex, in document order (the page sets no positive tabIndex), at a
 *   desktop window (1280 px) and a phone one (390 px). The browser scrolling each focused control into
 *   view is not modelled: the scripted layout places sections, not the controls inside them.
 */
import { describe, expect, it } from 'vitest';
import {
  displayed,
  findAll,
  navOf,
  openSite,
  partOf,
  pressNamed,
  useProduct,
  type PageNode,
  type Site,
} from '../../support/product';

useProduct();

/** The visitor scrolling down with the wheel, one gesture after the other, until the inquiry fills the window. */
async function wheelDown(site: Site): Promise<number> {
  let events = 0;
  while (site.window.share('captura') < site.window.height() && events < 100) {
    site.window.wheel(120);
    events += 1;
    await site.window.wait(200);
  }
  await site.window.wait(1300);
  return events;
}

/**
 * The visitor pressing only the scrolling keys: PageDown while a whole press still ends above the
 * inquiry, then ArrowDown until the inquiry fills the window. Whether the page prevented any of them.
 */
async function keyDown(site: Site): Promise<boolean> {
  let prevented = false;
  for (let presses = 0; site.window.share('captura') < site.window.height() && presses < 100; presses += 1) {
    const page = site.window.y() + 0.875 * site.window.height() <= site.window.layout.captura.top;
    prevented ||= site.window.key(page ? 'PageDown' : 'ArrowDown');
    await site.window.wait(200);
  }
  return prevented;
}

const FOCUSABLE = ['button', 'input', 'select', 'textarea'];

/** The page's tab order in a window `width` px wide (see the assumptions above). */
const tabOrder = (tree: readonly (PageNode | string)[], width: number) =>
  findAll(displayed(tree, width), (node) => {
    const { tabIndex } = node.props;
    if (typeof tabIndex === 'number') return tabIndex >= 0;
    if (node.type === 'a') return node.props.href !== undefined;
    return FOCUSABLE.includes(node.type) && node.props.disabled !== true && node.props.type !== 'hidden';
  });

describe('REQ-0212 — the visitor reaches the inquiry from the presentation by the means they choose', () => {
  it('happy: from the first panel, scrolling down reaches the inquiry', async () => {
    const site = openSite();
    await site.videoResult();
    const events = await wheelDown(site);
    expect([site.window.share('captura'), events < 100]).toEqual([site.window.height(), true]);
  });

  it('edge: using only the keyboard reaches the inquiry and the visitor can type in its first field', async () => {
    const site = openSite();
    await site.videoResult();
    const { prevented } = pressNamed(site, navOf, 'FORMULARIO & VOZ'); // Enter on the focused link
    const [first] = findAll([partOf(site.render(), 'captura')], (node) =>
      ['input', 'textarea', 'select', 'button'].includes(node.type),
    );
    await site.visitor.type('name', 'Ana');
    expect([
      prevented,
      site.window.share('captura'),
      site.window.focused,
      first?.type,
      first?.props.name,
      first?.props.type ?? 'text',
      first?.props.tabIndex === undefined && first?.props.disabled !== true,
      site.controller.getState().values.name,
    ]).toEqual([true, site.window.height(), ['captura'], 'input', 'name', 'text', true, 'Ana']);
  });

  it('edge: using only PageDown and the arrow keys from the first panel reaches the inquiry, and Tab from where the focus is reaches its first field, which takes what is typed', async () => {
    const outcomes: unknown[][] = [];
    for (const width of [1280, 390]) {
      const site = openSite();
      await site.videoResult();
      const scrollPrevented = await keyDown(site);
      const reached = site.window.share('captura') === site.window.height();
      const at = site.window.y();
      const tree = site.render();
      const order = tabOrder(tree, width);
      const [first] = tabOrder([partOf(tree, 'captura')], width);
      const tabs = order.findIndex((node) => node.props === first?.props) + 1;
      const tabPrevented = Array.from({ length: tabs }, () => site.window.key('Tab')).includes(true);
      site.window.focusInquiry(true); // the focus is now on the field Tab reached
      await site.visitor.type('name', 'Ana');
      outcomes.push([
        scrollPrevented,
        reached,
        site.window.focused,
        tabs > 0,
        order.some((node) => typeof node.props.tabIndex === 'number' && node.props.tabIndex > 0),
        tabPrevented,
        site.window.y() === at,
        first?.type,
        first?.props.name,
        first?.props.type ?? 'text',
        site.controller.getState().values.name,
      ]);
    }
    const expected = [false, true, [], true, false, false, true, 'input', 'name', 'text', 'Ana'];
    expect(outcomes).toEqual([expected, expected]);
  });

  it('error: with the background video not loading, scrolling down reaches the inquiry', async () => {
    const site = openSite({ video: 'unavailable' });
    await site.videoResult();
    const events = await wheelDown(site);
    expect([site.window.share('captura'), events < 100]).toEqual([site.window.height(), true]);
  });
});
