// @unit[site-footer]
// Unit tests of site-footer (docs/design/frontend.md, "Page and presentation"), written before the code.
// Requirements: REQ-0259 (only the approved elements, the copyright with the current year), REQ-0256
// (the only external links are the two GitHub profiles), REQ-0257 (every link-looking element has a
// destination), REQ-0258 (a profile opens in another tab, without access to the site's tab), REQ-0234
// (internal links point only to the four sections), REQ-0235 (a link goes to its section), REQ-0255
// (the texts claim only what the product does). Architecture threat capture T: both GitHub links carry
// rel="noopener noreferrer" and the test fails without it. Interface capture crosses the trust boundary
// (input-validation).
//
// Assumptions: presentational, rendered with react-dom/server in a probe that keeps the element tree, whose
// handlers are called directly; props are `{year, onAction}`; an internal link is an <a href="#section">
// whose click calls preventDefault and emits `{type: 'go', section}`; the footer is a <footer> element;
// the year range -271821..275760 is Date's, so there is no value just outside it.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NavAction, SectionId } from './landing-page';
import { SiteFooter } from './site-footer';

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

/** The visible text of a markup: tags removed, entities decoded, white space collapsed. */
function plain(html: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
  const unescaped = html.replace(/&(amp|lt|gt|quot|#x27);/g, (_all, name: string) => entities[name] as string);
  const untagged = unescaped.replace(/<[^>]*>/g, ' ');
  return untagged.replace(/\s+/g, ' ').trim();
}

const fakeEvent = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn(), currentTarget: {}, target: {} });
// ---- end of the tree probe ----

function footer(year = 2026) {
  const actions: NavAction[] = [];
  const onAction = vi.fn((action: NavAction) => void actions.push(action));
  const { html, tree } = render(createElement(SiteFooter, { year, onAction }));
  return { html, tree, actions };
}

const anchors = (tree: ReactNode) => findAll(tree, (el) => el.type === 'a');
const hrefOf = (found: Found) => String(found.el.props.href);
const internal = (tree: ReactNode) => anchors(tree).filter((found) => hrefOf(found).startsWith('#'));
const external = (tree: ReactNode) => anchors(tree).filter((found) => /^https?:/.test(hrefOf(found)));

const SECTION_LINKS: [string, string, SectionId][] = [
  ['INICIO', '#inicio', 'inicio'],
  ['FORMULARIO & VOZ', '#captura', 'captura'],
  ['VENTAJAS', '#ventajas', 'ventajas'],
  ['PREGUNTAS', '#preguntas', 'preguntas'],
];
const PROFILES = ['https://github.com/Trazodigital', 'https://github.com/MFei8ht'];
const COPYRIGHT = (year: number) => `© ${year} TBO STUDIO — Trazodigital. Todos los derechos reservados.`;

describe('site-footer — its approved content (REQ-0259)', () => {
  // @unit[site-footer]
  it('holds TBO STUDIO, its line and the four section names (REQ-0259 happy)', () => {
    const { html } = footer();
    const text = plain(html);
    const names = SECTION_LINKS.map(([label]) => label);
    const wanted = ['TBO STUDIO', 'Cuéntanos tu proyecto, por escrito o por voz.', ...names];
    expect([text.length > 0, wanted.filter((part) => !text.includes(part))]).toEqual([true, []]);
  });

  // @unit[site-footer]
  it('is one footer element', () => {
    const { tree } = footer();
    expect(findAll(tree, (el) => el.type === 'footer').length).toBe(1);
  });

  // @unit[site-footer]
  it('says © with the current year, TBO STUDIO — Trazodigital. Todos los derechos reservados. (REQ-0259 happy)', () => {
    expect(plain(footer(2026).html).includes(COPYRIGHT(2026))).toBe(true);
  });

  // @unit[site-footer]
  it.each([-271821, 0, 1999, 275760])('writes the year %i it is given (the range of Date)', (year) => {
    expect(plain(footer(year).html).includes(COPYRIGHT(year))).toBe(true);
  });

  // @unit[site-footer]
  it('has no green status capsule and no Solución, Arquitectura or Legal columns (REQ-0259 edge)', () => {
    const { html, tree } = footer();
    const unwanted = /Soluci[oó]n|Arquitectura|Legal|sistemas operando|99\.98|en l[ií]nea/i;
    expect([unwanted.test(plain(html)), anchors(tree).length]).toEqual([false, 6]);
  });

  // @unit[site-footer]
  it('claims no response time, no unmeasured metric and no integration the product lacks (REQ-0255)', () => {
    const text = plain(footer().html);
    const claims = /respuesta en|\d+\s*(horas|minutos|segundos)|99\.\d+\s*%|Airtable|HubSpot|Notion/i;
    expect([text.includes('TBO STUDIO'), claims.test(text)]).toEqual([true, false]);
  });
});

describe('site-footer — the internal links (REQ-0234, REQ-0235, REQ-0257)', () => {
  // @unit[site-footer]
  it('links the four sections, in this order, and only them (REQ-0234 happy)', () => {
    const { tree } = footer();
    const seen = internal(tree).map((found) => [textOf(found.el), hrefOf(found)]);
    expect(seen).toEqual(SECTION_LINKS.map(([label, href]) => [label, href]));
  });

  // @unit[site-footer]
  it.each(SECTION_LINKS)('emits go for %s and stops the browser jump (REQ-0235)', (label, _href, section) => {
    const { tree, actions } = footer();
    const link = internal(tree).find((found) => textOf(found.el) === label);
    const event = fakeEvent();
    (link?.el.props.onClick as Handler)?.(event);
    expect([actions, event.preventDefault.mock.calls.length]).toEqual([[{ type: 'go', section }], 1]);
  });

  // @unit[site-footer]
  it('has no empty link and none that points only to # (REQ-0257 edge)', () => {
    const { tree } = footer();
    const empty = anchors(tree).filter((found) => ['', '#'].includes(hrefOf(found).trim()) || !found.el.props.href);
    expect([anchors(tree).length, empty.length]).toEqual([6, 0]);
  });

  // @unit[site-footer]
  it('has no link beyond the four sections and the two profiles (REQ-0257 happy)', () => {
    const { tree } = footer();
    const allowed = [...SECTION_LINKS.map((l) => l[1]), ...PROFILES];
    const stray = anchors(tree).filter((found) => !allowed.includes(hrefOf(found)));
    expect([anchors(tree).length, stray.length]).toEqual([6, 0]);
  });
});

describe('site-footer — the two GitHub profiles (REQ-0256, REQ-0258, external link count 2)', () => {
  // @unit[site-footer]
  it('has exactly two external links, the two profiles, in the footer (REQ-0256 happy)', () => {
    const { tree } = footer();
    expect(external(tree).map(hrefOf)).toEqual(PROFILES);
  });

  // @unit[site-footer]
  it('has no legal or social-network link (REQ-0256 edge)', () => {
    const { tree } = footer();
    const networks = /twitter|x\.com|linkedin|facebook|instagram|legal|privacidad/i;
    const social = anchors(tree).filter((found) => networks.test(hrefOf(found)));
    expect([external(tree).length, social.length]).toEqual([2, 0]);
  });

  // @unit[site-footer]
  it('opens each profile in another tab (REQ-0258 happy)', () => {
    const { tree } = footer();
    expect(external(tree).map((found) => found.el.props.target)).toEqual(['_blank', '_blank']);
  });

  // @unit[site-footer] @security[input-validation]
  it('gives both profile links rel="noopener noreferrer", so the opened page cannot reach window.opener', () => {
    const { tree } = footer();
    const rels = external(tree).map((found) => String(found.el.props.rel ?? '').split(/\s+/));
    const missing = rels.map((tokens) => ['noopener', 'noreferrer'].filter((token) => !tokens.includes(token)));
    expect([rels.length, missing]).toEqual([2, [[], []]]);
  });

  // @unit[site-footer]
  it('emits no navigation action on a press of a profile link: the inquiry is left alone (REQ-0258 error)', () => {
    const { tree, actions } = footer();
    for (const link of external(tree)) (link.el.props.onClick as Handler)?.(fakeEvent());
    expect([external(tree).length, actions]).toEqual([2, []]);
  });
});

describe('site-footer — what the visitor typed or said never reaches it (threat capture T and E)', () => {
  // @unit[site-footer] @security[input-validation]
  it('renders its texts as React text, never through dangerouslySetInnerHTML', () => {
    const { tree } = footer();
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([anchors(tree).length, unsafe]).toEqual([6, 0]);
  });
});
