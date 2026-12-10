// @unit[advantages-section]
// Unit tests of advantages-section (docs/design/frontend.md, "Page and presentation"), written before the code.
// Requirements: REQ-0248 (only the title and three cards, no Diferenciales Clave, subtitle or Conoce más),
// REQ-0249 (the approved text of each card), REQ-0250 (the cards enter once, when 15 % of the section is in
// view, and stay), REQ-0232 (translucent glass cards, blurred, radius 28 px), REQ-0231 (the accents), REQ-0228
// (reduced motion: visible from the start, no entrance), REQ-0255 (no unfounded claim). Ranges: share of the
// section in view 0..1, entrance threshold 0.15, card count 3. Interface capture crosses the trust boundary
// (input-validation).
//
// Assumptions: the entrance is the pure rule `advantagesEntered(alreadyEntered, shareInView)`, which refuses a
// share outside 0..1 with a RangeError, and `ENTRANCE_THRESHOLD` is 0.15; the component takes `{still}` and its
// IntersectionObserver is an effect the Node environment does not run, so the markup read is the first render.
// Markers the tests read: the section root carries data-entered ("true" once the cards are shown: at the first
// render with reduced motion, "false" without it); each card carries data-card. A glass card is accepted as
// style (borderRadius 28, backdropFilter holding blur, a background rgba with an alpha below 1) or as the
// Tailwind classes rounded-[28px], backdrop-blur-* and bg-<colour>/<n>. The icons are lucide's, painted with the
// card's accent as their stroke or colour; the accents of D31 are the only colours the markup holds.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { advantagesEntered, AdvantagesSection, ENTRANCE_THRESHOLD } from './advantages-section';

// ---- tree probe (inline: a helper module would be code in a test-only commit) ----
type Element = ReactElement<Record<string, unknown>>;
interface Found {
  el: Element;
  ancestors: Element[];
}
interface ClassLike {
  prototype?: { isReactComponent?: unknown };
}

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
// ---- end of the tree probe ----

const section = (still = false) => render(createElement(AdvantagesSection, { still }));
const cards = (tree: ReactNode) => findAll(tree, (el) => el.props['data-card'] !== undefined);
const flat = (value: unknown) => JSON.stringify(value ?? {}).replace(/\s/g, '');
const classOf = (el: Element) => String(el.props.className ?? '');

const TITLE = '¿Por qué elegir TBO Studio?';
const TEXTS = {
  speed: 'Completa la consulta con el teclado o con la voz. Puedes alternar cuando quieras.',
  privacy: 'El micrófono se activa sólo cuando lo pulsas. La consulta llega a TBO sólo cuando la confirmas.',
  performance: 'TBO recibe tu contacto y los detalles del proyecto juntos, listos para revisar.',
};
const CARDS: [string, string, string][] = [
  ['Velocidad', 'Escribe o habla', TEXTS.speed],
  ['Privacidad', 'Tú decides qué se envía', TEXTS.privacy],
  ['Rendimiento', 'Todo en un resumen', TEXTS.performance],
];
const ACCENTS = ['#0D9488', '#06B6D4', '#3B82F6'];
const PALETTE = ['#0D9488', '#06B6D4', '#3B82F6', '#34D399', '#0D1722', '#EAF1F5'];

describe('advantages-section — the entrance rule (share of the section in view 0..1, threshold 0.15)', () => {
  // @unit[advantages-section]
  it('enters at 15 % of the section in view: the threshold is 0.15', () => {
    expect([ENTRANCE_THRESHOLD, advantagesEntered(false, 0.15)]).toEqual([0.15, true]);
  });

  // @unit[advantages-section]
  it.each([0, 0.05, 0.14, 0.1499])('has not entered at %f, below the threshold', (share) => {
    expect([advantagesEntered(false, share), advantagesEntered(false, 0.2)]).toEqual([false, true]);
  });

  // @unit[advantages-section]
  it.each([0.15, 0.5, 1])('enters at %f, from the threshold up to the whole section (max)', (share) => {
    expect(advantagesEntered(false, share)).toBe(true);
  });

  // @unit[advantages-section]
  it.each([0, 0.01, 0.5, 1])('stays entered when the visitor leaves and comes back, at %f (REQ-0250)', (share) => {
    expect([advantagesEntered(true, share), advantagesEntered(false, 0.01)]).toEqual([true, false]);
  });

  // @unit[advantages-section]
  it.each([-0.01, 1.01, Number.NaN])('refuses the share %f, outside 0..1, with a RangeError', (share) => {
    expect(() => advantagesEntered(false, share)).toThrow(RangeError);
  });
});

describe('advantages-section — only the title and three cards (REQ-0248, REQ-0249)', () => {
  // @unit[advantages-section]
  it('holds the title and three cards, in this order (card count 3..3)', () => {
    const { tree } = section();
    expect([textLeaves(tree)[0], cards(tree).length]).toEqual([TITLE, 3]);
  });

  // @unit[advantages-section]
  it.each([0, 1, 2])('writes card %i with its approved tag, title and text (REQ-0249 happy)', (index) => {
    const { tree } = section();
    const [card] = cards(tree).slice(index, index + 1);
    const [tag, title, text] = CARDS[index] ?? [];
    expect(textLeaves(card?.el)).toEqual([tag, title, text]);
  });

  // @unit[advantages-section]
  it('holds nothing else: no Diferenciales Clave, no subtitle, no Conoce más (REQ-0248 edge)', () => {
    const { tree } = section();
    const expected = [TITLE, ...CARDS.flat()];
    const links = findAll(tree, (el) => el.type === 'a' || el.type === 'button').length;
    expect([textLeaves(tree), links]).toEqual([expected, 0]);
  });

  // @unit[advantages-section]
  it('has no icon-less card: each card draws one icon in its accent, in order #0D9488, #06B6D4, #3B82F6', () => {
    const { tree } = section();
    const paintedIn = (card: Found) => renderToStaticMarkup(card.el).toUpperCase();
    const accents = cards(tree).map((card) => ACCENTS.filter((accent) => paintedIn(card).includes(accent)));
    expect(accents).toEqual([[ACCENTS[0]], [ACCENTS[1]], [ACCENTS[2]]]);
  });

  // @unit[advantages-section]
  it('uses no colour outside the palette of D31 (REQ-0231)', () => {
    const { html } = section();
    const colours = (html.match(/#[0-9a-f]{6}\b/gi) ?? []).map((colour) => colour.toUpperCase());
    const foreign = colours.filter((colour) => !PALETTE.includes(colour));
    expect([colours.length > 0, foreign]).toEqual([true, []]);
  });

  // @unit[advantages-section]
  it('claims no response time, no unmeasured metric and no integration the product lacks (REQ-0255)', () => {
    const { html, tree } = section();
    const claims = /respuesta en|\d+\s*(horas|minutos|segundos)|99\.\d+\s*%|Airtable|HubSpot|Notion/i;
    expect([cards(tree).length, claims.test(html)]).toEqual([3, false]);
  });
});

describe('advantages-section — glass cards (REQ-0232, radius 28 px)', () => {
  const radius = (el: Element) => {
    return /"borderRadius":("28px"|28)\b/.test(flat(el.props.style)) || /rounded-\[28px\]/.test(classOf(el));
  };
  const blurs = (el: Element) => {
    const inStyle = /"(backdropFilter|WebkitBackdropFilter)":"[^"]*blur\(/.test(flat(el.props.style));
    return inStyle || /backdrop-blur/.test(classOf(el));
  };
  const translucent = (el: Element) => {
    const inStyle = /"background(Color)?":"rgba?\([^)]*,0?\.\d+\)"/.test(flat(el.props.style));
    const classes = classOf(el);
    const inClass = /\bbg-[a-z]+(-\d+)?\/\d+\b/.test(classes) || /\bbg-\[rgba?\([^\]]*,0?\.\d+\)\]/.test(classes);
    return inStyle || inClass;
  };

  // @unit[advantages-section]
  it('draws each card translucent, blurred and with a radius of 28 px (REQ-0232 happy)', () => {
    const { tree } = section();
    const marks = cards(tree).map((card) => [radius(card.el), blurs(card.el), translucent(card.el)]);
    expect(marks).toEqual([
      [true, true, true],
      [true, true, true],
      [true, true, true],
    ]);
  });
});

describe('advantages-section — the entrance and reduced motion (REQ-0250, REQ-0228)', () => {
  const root = (tree: ReactNode) => findAll(tree, (el) => el.props['data-entered'] !== undefined)[0];

  // @unit[advantages-section]
  it('has the cards waiting for the entrance at the first render, without reduced motion (REQ-0250 happy)', () => {
    const { tree } = section(false);
    expect([cards(tree).length, String(root(tree)?.el.props['data-entered'])]).toEqual([3, 'false']);
  });

  // @unit[advantages-section]
  it('shows the cards from the start with reduced motion, with no entrance (REQ-0228 happy)', () => {
    const { tree } = section(true);
    const styles = findAll(tree, (el) => el.props.style !== undefined).map((found) => found.el.props.style as object);
    const hidden = styles.filter((style) => {
      return Object.entries(style).some(([name, value]) => name === 'opacity' && Number(value) === 0);
    });
    expect([cards(tree).length, String(root(tree)?.el.props['data-entered']), hidden.length]).toEqual([3, 'true', 0]);
  });
});

describe('advantages-section — nothing the visitor wrote reaches it (threat capture T and E)', () => {
  // @unit[advantages-section] @security[input-validation]
  it('renders its texts as React text, never through dangerouslySetInnerHTML', () => {
    const { tree } = section();
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([cards(tree).length, textOf(tree).includes(TITLE), unsafe]).toEqual([3, true, 0]);
  });
});
