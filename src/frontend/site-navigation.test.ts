// @unit[site-navigation]
// Unit tests of site-navigation (docs/design/frontend.md, "Page and presentation"), written before the code.
// Requirements: REQ-0236 (from 1024 px: TBO STUDIO, the four links and MENU, no NEWS), REQ-0237 (below
// 1024 px: TBO STUDIO and the hamburger only), REQ-0238 (the navbar is not fixed), REQ-0239 (staggered
// entrance, entrance delay 0..650 ms, duration 0..600 ms), REQ-0240 (MENU and the hamburger open the
// full-screen menu, with only the brand, Cerrar and the four links), REQ-0242 (Cerrar and Escape close it,
// Escape with the menu closed does nothing), REQ-0243 (a menu link goes to its section), REQ-0235
// (a link goes to its section, TBO STUDIO to the first panel), REQ-0234 and REQ-0257 (links only to the
// four sections), REQ-0228 (reduced motion: everything visible at once), REQ-0255 (no unfounded claim).
// Interface capture crosses the trust boundary (input-validation).
//
// Assumptions: presentational, rendered with react-dom/server in a probe that keeps the element tree, whose
// handlers are called directly; props are `{menuOpen, still, onAction}`. Markers the tests read: the navbar is
// the <nav> element outside the dialog; the menu is the element with role="dialog"; MENU is a <button> whose
// text is MENU; the hamburger is the <button> carrying data-nav="hamburger"; Cerrar is the <button> whose text is
// Cerrar. "From 1024 px" is Tailwind's lg breakpoint (stack: tailwindcss 3.4.19, default screens): what shows
// only from there carries `hidden` and an `lg:` display class, the hamburger carries `lg:hidden`. The stack
// has no DOM, so the focus rules of D25 and ADR-0018 (focus to Cerrar, Tab kept inside, focus returned) are
// left to the software suite. Escape is the pure rule `escapeAction`; the entrance is the pure rule
// `entranceTiming`, which refuses an index outside 0..5 with a RangeError.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NavAction, SectionId } from './landing-page';
import { entranceTiming, escapeAction, SiteNavigation } from './site-navigation';

// ---- tree probe (inline: a helper module would be code in a test-only commit) ----
type Element = ReactElement<Record<string, unknown>>;
interface Found {
  el: Element;
  ancestors: Element[];
}
interface ClassLike {
  prototype?: { isReactComponent?: unknown };
}
type Handler = ((e: unknown) => void) | undefined;

function expand(node: ReactNode, leaves: Set<unknown>): ReactNode {
  if (Array.isArray(node)) return node.map((child) => expand(child as ReactNode, leaves));
  if (!isValidElement(node)) return node;
  const element = node as Element;
  const type = element.type as unknown;
  if (leaves.has(type)) return node;
  if (typeof type === 'function' && !(type as ClassLike).prototype?.isReactComponent) {
    return expand((type as (props: unknown) => ReactNode)(element.props), leaves);
  }
  if (typeof type === 'object' && type !== null) {
    const wrapper = type as { render?: (props: unknown, ref: unknown) => ReactNode; type?: unknown };
    if (typeof wrapper.render === 'function') return expand(wrapper.render(element.props, null), leaves);
    if (wrapper.type !== undefined) {
      return expand(createElement(wrapper.type as never, element.props as never), leaves);
    }
  }
  if (element.props.children === undefined) return node;
  return cloneElement(element, { children: expand(element.props.children as ReactNode, leaves) } as never);
}

function render(element: ReactElement, leaves: unknown[] = []) {
  let tree: ReactNode = null;
  function Probe(): ReactElement {
    tree = expand(element, new Set(leaves));
    return createElement(Fragment, null, tree);
  }
  const html = renderToStaticMarkup(createElement(Probe));
  return { html, tree: tree as ReactNode };
}

function walk(node: ReactNode, visit: (found: Found) => void, ancestors: Element[] = []): void {
  if (Array.isArray(node)) return node.forEach((child) => walk(child as ReactNode, visit, ancestors));
  if (!isValidElement(node)) return;
  const element = node as Element;
  visit({ el: element, ancestors });
  walk(element.props.children as ReactNode, visit, [...ancestors, element]);
}

function findAll(tree: ReactNode, predicate: (el: Element) => boolean): Found[] {
  const found: Found[] = [];
  walk(tree, (entry) => {
    if (predicate(entry.el)) found.push(entry);
  });
  return found;
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (isValidElement(node)) return textOf((node as Element).props.children as ReactNode);
  return '';
}

function textLeaves(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap((child) => textLeaves(child as ReactNode));
  if (typeof node === 'string' || typeof node === 'number') return String(node).trim() ? [String(node).trim()] : [];
  if (isValidElement(node)) return textLeaves((node as Element).props.children as ReactNode);
  return [];
}

const fakeEvent = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn(), currentTarget: {}, target: {} });
// ---- end of the tree probe ----

function navigation(options: { menuOpen?: boolean; still?: boolean } = {}) {
  const actions: NavAction[] = [];
  const onAction = vi.fn((action: NavAction) => void actions.push(action));
  const props = { menuOpen: options.menuOpen ?? false, still: options.still ?? false, onAction };
  const { html, tree } = render(createElement(SiteNavigation, props));
  return { html, tree, actions };
}

const isDialog = (el: Element) => el.props.role === 'dialog';
const classOf = (el: Element) => String(el.props.className ?? '');
const dialog = (tree: ReactNode) => findAll(tree, isDialog)[0];

function navbar(tree: ReactNode): Found | undefined {
  const inDialog = (found: Found) => isDialog(found.el) || found.ancestors.some(isDialog);
  return findAll(tree, (el) => el.type === 'nav').find((found) => !inDialog(found));
}

function inside(found: Found | undefined, kind: 'a' | 'button'): Found[] {
  return found ? findAll(found.el, (el) => el.type === kind) : [];
}

/** The classes of an element and of the ancestors it has inside the navbar. */
function chain(item: Found, root: Found | undefined): string {
  const start = root ? item.ancestors.indexOf(root.el) : 0;
  return [...item.ancestors.slice(Math.max(start, 0)), item.el].map(classOf).join(' ');
}

const isHamburger = (el: Element) => el.type === 'button' && el.props['data-nav'] === 'hamburger';

const LINKS: [string, string, SectionId][] = [
  ['INICIO', '#inicio', 'inicio'],
  ['FORMULARIO & VOZ', '#captura', 'captura'],
  ['VENTAJAS', '#ventajas', 'ventajas'],
  ['PREGUNTAS', '#preguntas', 'preguntas'],
];
const BRAND: [string, string, SectionId] = ['TBO STUDIO', '#inicio', 'inicio'];
const LABELS = LINKS.map(([label]) => label);
const HIDDEN = /(^|\s)hidden(\s|$)/;
const FROM_LG = /\blg:(flex|inline-flex|block|inline-block|grid)\b/;

describe('site-navigation — the navbar from 1024 px (REQ-0236, REQ-0234, REQ-0257)', () => {
  // @unit[site-navigation]
  it('shows TBO STUDIO, INICIO, FORMULARIO & VOZ, VENTAJAS, PREGUNTAS and MENU, with their destinations', () => {
    const { tree } = navigation();
    const root = navbar(tree);
    const links = inside(root, 'a').map((found) => [textOf(found.el), String(found.el.props.href)]);
    const menu = inside(root, 'button').filter((found) => textOf(found.el).trim() === 'MENU');
    expect([links, menu.length]).toEqual([[[BRAND[0], BRAND[1]], ...LINKS.map(([l, h]) => [l, h])], 1]);
  });

  // @unit[site-navigation]
  it('has no NEWS (REQ-0236 edge)', () => {
    const { html, tree } = navigation();
    expect([inside(navbar(tree), 'a').length, /NEWS/.test(html)]).toEqual([5, false]);
  });

  // @unit[site-navigation]
  it('claims no response time, no unmeasured metric and no integration the product lacks (REQ-0255)', () => {
    const { html, tree } = navigation({ menuOpen: true });
    const claims = /respuesta en|\d+\s*(horas|minutos|segundos)|99\.\d+\s*%|Airtable|HubSpot|Notion/i;
    expect([inside(navbar(tree), 'a').length, claims.test(html)]).toEqual([5, false]);
  });

  // @unit[site-navigation]
  it('is not fixed: it leaves the screen with the page (REQ-0238)', () => {
    const { tree } = navigation();
    const root = navbar(tree);
    const items = [...inside(root, 'a'), ...inside(root, 'button')];
    const fixed = items.filter((found) => {
      const style = JSON.stringify([...found.ancestors, found.el].map((el) => el.props.style ?? {}));
      return /\b(fixed|sticky)\b/.test(chain(found, root)) || /"position":"(fixed|sticky)"/.test(style);
    });
    expect([Boolean(root), items.length, fixed.length]).toEqual([true, 7, 0]);
  });
});

describe('site-navigation — what shows from 1024 px and what below (REQ-0236, REQ-0237)', () => {
  // @unit[site-navigation]
  it('always shows TBO STUDIO: no class hides it at any width', () => {
    const { tree } = navigation();
    const root = navbar(tree);
    const brand = inside(root, 'a').find((found) => textOf(found.el) === 'TBO STUDIO');
    expect([Boolean(brand), brand ? /\bhidden\b/.test(chain(brand, root)) : null]).toEqual([true, false]);
  });

  // @unit[site-navigation]
  it.each(LABELS)('shows the link %s only from the lg breakpoint, 1024 px (REQ-0237)', (label) => {
    const { tree } = navigation();
    const root = navbar(tree);
    const link = inside(root, 'a').find((found) => textOf(found.el) === label);
    const classes = link ? chain(link, root) : '';
    expect([HIDDEN.test(classes), FROM_LG.test(classes)]).toEqual([true, true]);
  });

  // @unit[site-navigation]
  it('shows MENU only from the lg breakpoint, 1024 px, and not beside the hamburger (REQ-0237 happy)', () => {
    const { tree } = navigation();
    const root = navbar(tree);
    const menu = inside(root, 'button').find((found) => textOf(found.el).trim() === 'MENU');
    const classes = menu ? chain(menu, root) : '';
    expect([HIDDEN.test(classes), FROM_LG.test(classes)]).toEqual([true, true]);
  });

  // @unit[site-navigation]
  it('shows the hamburger below the lg breakpoint and hides it from there', () => {
    const { tree } = navigation();
    const burger = findAll(tree, isHamburger)[0];
    const classes = burger ? chain(burger, navbar(tree)) : '';
    const shown = [findAll(tree, isHamburger).length, /\blg:hidden\b/.test(classes), HIDDEN.test(classes)];
    expect(shown).toEqual([1, true, false]);
  });
});

describe('site-navigation — what a press emits (REQ-0235, REQ-0240)', () => {
  // @unit[site-navigation]
  it.each([BRAND, ...LINKS])('emits go for %s and stops the browser jump (REQ-0235)', (label, _href, section) => {
    const { tree, actions } = navigation();
    const link = inside(navbar(tree), 'a').find((found) => textOf(found.el) === label);
    const event = fakeEvent();
    (link?.el.props.onClick as Handler)?.(event);
    expect([actions, event.preventDefault.mock.calls.length]).toEqual([[{ type: 'go', section }], 1]);
  });

  // @unit[site-navigation]
  it('emits menu-open on a press of MENU (REQ-0240 happy)', () => {
    const { tree, actions } = navigation();
    const menu = inside(navbar(tree), 'button').find((found) => textOf(found.el).trim() === 'MENU');
    (menu?.el.props.onClick as Handler)?.(fakeEvent());
    expect([Boolean(menu), actions]).toEqual([true, [{ type: 'menu-open' }]]);
  });

  // @unit[site-navigation]
  it('emits menu-open on a press of the hamburger (REQ-0240 happy, REQ-0237 edge)', () => {
    const { tree, actions } = navigation();
    const burger = findAll(tree, isHamburger)[0];
    (burger?.el.props.onClick as Handler)?.(fakeEvent());
    expect([Boolean(burger), actions]).toEqual([true, [{ type: 'menu-open' }]]);
  });
});

describe('site-navigation — the full-screen menu (REQ-0240, REQ-0242, REQ-0243)', () => {
  // @unit[site-navigation]
  it('renders no menu while it is closed, and one dialog while it is open', () => {
    const closed = findAll(navigation({ menuOpen: false }).tree, isDialog).length;
    const open = findAll(navigation({ menuOpen: true }).tree, isDialog).length;
    expect([closed, open]).toEqual([0, 1]);
  });

  // @unit[site-navigation]
  it('holds only the brand, Cerrar and the four links (REQ-0240 edge)', () => {
    const { tree } = navigation({ menuOpen: true });
    const texts = textLeaves(dialog(tree)?.el).sort();
    const wanted = ['TBO STUDIO', 'Cerrar', ...LINKS.map(([label]) => label)].sort();
    expect(texts).toEqual(wanted);
  });

  // @unit[site-navigation]
  it('links INICIO, FORMULARIO & VOZ, VENTAJAS and PREGUNTAS to their sections, and no other (REQ-0243)', () => {
    const { tree } = navigation({ menuOpen: true });
    const links = inside(dialog(tree), 'a').map((found) => [textOf(found.el), String(found.el.props.href)]);
    expect(links.filter(([label]) => label !== 'TBO STUDIO')).toEqual(LINKS.map(([label, href]) => [label, href]));
  });

  // @unit[site-navigation]
  it.each(LINKS)('emits go for the menu link %s (REQ-0243 happy)', (label, _href, section) => {
    const { tree, actions } = navigation({ menuOpen: true });
    const link = inside(dialog(tree), 'a').find((found) => textOf(found.el) === label);
    const event = fakeEvent();
    (link?.el.props.onClick as Handler)?.(event);
    expect([actions, event.preventDefault.mock.calls.length]).toEqual([[{ type: 'go', section }], 1]);
  });

  // @unit[site-navigation]
  it('emits menu-close on a press of Cerrar (REQ-0242 happy)', () => {
    const { tree, actions } = navigation({ menuOpen: true });
    const close = inside(dialog(tree), 'button').find((found) => textOf(found.el).trim() === 'Cerrar');
    (close?.el.props.onClick as Handler)?.(fakeEvent());
    expect([Boolean(close), actions]).toEqual([true, [{ type: 'menu-close' }]]);
  });
});

describe('site-navigation — Escape (REQ-0242)', () => {
  // @unit[site-navigation]
  it('closes an open menu on Escape (happy) and does nothing with the menu closed (edge)', () => {
    expect([escapeAction(true, 'Escape'), escapeAction(false, 'Escape')]).toEqual([{ type: 'menu-close' }, null]);
  });

  // @unit[site-navigation]
  it.each(['Enter', 'Tab', ' ', 'ArrowDown', 'escape'])('does nothing on %j, with the menu open', (key) => {
    expect([escapeAction(true, 'Escape'), escapeAction(true, key)]).toEqual([{ type: 'menu-close' }, null]);
  });
});

describe('site-navigation — the entrance (REQ-0239, REQ-0228, delay 0..650 ms, duration 0..600 ms)', () => {
  // @unit[site-navigation]
  it.each([
    [0, 250],
    [1, 330],
    [2, 410],
    [3, 490],
    [4, 570],
    [5, 650],
  ])('starts item %i %i ms after mount, for 600 ms, one after another (150 + 100 + 80 x i)', (index, delay) => {
    expect(entranceTiming(index, false)).toEqual({ delayMs: delay, durationMs: 600 });
  });

  // @unit[site-navigation]
  it('shows every item at once with reduced motion: no delay, no duration (REQ-0228)', () => {
    const none = { delayMs: 0, durationMs: 0 };
    const still = [0, 5].map((index) => entranceTiming(index, true));
    expect([entranceTiming(5, false).delayMs, still]).toEqual([650, [none, none]]);
  });

  // @unit[site-navigation]
  it.each([-1, 6, 100])('refuses the index %i, just outside 0..5, with a RangeError', (index) => {
    expect(() => entranceTiming(index, false)).toThrow(RangeError);
  });

  // @unit[site-navigation]
  it('shows the navbar and the open menu with no hidden item or animation under reduced motion (REQ-0228 edge)', () => {
    const { tree } = navigation({ menuOpen: true, still: true });
    const styles = findAll(tree, (el) => el.props.style !== undefined).map((found) => found.el.props.style as object);
    const animated = styles.filter((style) => {
      return Object.entries(style).some(([name, value]) => {
        return /^(animation|transition)/.test(name) || (name === 'opacity' && Number(value) === 0);
      });
    });
    expect([inside(dialog(tree), 'a').length, inside(navbar(tree), 'a').length, animated.length]).toEqual([5, 5, 0]);
  });
});

describe('site-navigation — nothing the visitor wrote reaches it (threat capture T and E)', () => {
  // @unit[site-navigation] @security[input-validation]
  it('renders its texts as React text, never through dangerouslySetInnerHTML', () => {
    const { tree } = navigation({ menuOpen: true });
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([inside(dialog(tree), 'a').length, unsafe]).toEqual([5, 0]);
  });
});
