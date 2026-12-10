// @unit[narrative-panels]
// Unit tests of narrative-panels (docs/design/frontend.md, "Page and presentation" and D18), written before
// the code. Requirements: REQ-0215 (the three approved texts), REQ-0222 (panel 1 has no button, panels 2 and
// 3 only the circular down arrow, bottom right), REQ-0223 (the arrow goes to the inquiry section), REQ-0218
// (the fade between panels, ending with the video sharp, none past the last hand-off), REQ-0228 (reduced
// motion: no flash, blur or zoom, the adjacent panel at once), REQ-0213 (opening on panel 1), REQ-0257 (the
// arrow has a destination), REQ-0255 (no unfounded claim). Ranges: panel progress 0..1, visible panel 0..2,
// video blur 0..10 px, zoom 1..1.12, brightness 0.7..0.95, saturation 0.95..1.1, mist opacity 0..0.65, panel
// track height 380 % of the window. Interface capture crosses the trust boundary (input-validation).
//
// Assumptions: the look is the pure function `narrativeLook(progress, still)` returning
// `{visiblePanel, mistOpacity, videoLook: {blurPx, zoom, brightness, saturation}}`; a progress outside 0..1 (or not
// a number) is refused with a RangeError. From D18: the fade intensity c is a smoothstep that is 1 at the
// hand-offs 0.3 and 0.65, 0 at 0.07 from each and elsewhere, and symmetric around it; the depth d is
// min(1, 1.2 x progress); mist = 0.65c, blur = 10c px, zoom = 1 + 0.04c + 0.08d, brightness = 0.95 - 0.25d,
// saturation = 1.1 - 0.15d; with reduced motion c = d = 0. The panel shown is the one nearest the rest points 0,
// 0.475 and 1, the hand-offs being 0.3 and 0.65 (progress exactly on a hand-off is not tested). The text
// opacities between rest points follow the prototype and are not tested. Markers the tests read: each panel
// carries data-panel (0..2) and data-visible ("true" or "false"); the track carries data-panel-track with
// style height 380vh; the mist overlay carries data-mist with style opacity; the arrow is an <a href="#captura">
// with the classes rounded-full, bottom-* and right-* and a lucide arrow-down or chevron-down icon.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NavAction } from './landing-page';
import { NarrativePanels, narrativeLook } from './narrative-panels';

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

const fakeEvent = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn(), currentTarget: {}, target: {} });
// ---- end of the tree probe ----

function panels(progress: number, still = false) {
  const actions: NavAction[] = [];
  const onAction = vi.fn((action: NavAction) => void actions.push(action));
  const { html, tree } = render(createElement(NarrativePanels, { progress, still, onAction }));
  return { html, tree, actions };
}

const panelElements = (tree: ReactNode) => findAll(tree, (el) => el.props['data-panel'] !== undefined);
const visible = (tree: ReactNode) => panelElements(tree).filter((p) => String(p.el.props['data-visible']) === 'true');
const isControl = (el: Element) => el.type === 'a' || el.type === 'button';
const controls = (found: Found | undefined) => (found ? findAll(found.el, isControl) : []);
const REFUSED = [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, -1];

const TEXTS: [number, number, string[]][] = [
  [0, 0, ['TBO STUDIO', 'Captura leads en tiempo real']],
  [0.475, 1, ['ESTA WEB AHORA ESCUCHA.']],
  [1, 2, ['LA VOZ DEL FUTURO, TRABAJANDO HOY.']],
];

/** [the visible panel, whether the zoom is a real scale]: a stub returning zeros fails the second. */
function shown(progress: number): [number, boolean] {
  const look = narrativeLook(progress, false);
  return [look.visiblePanel, look.videoLook.zoom >= 1];
}

describe('narrative-panels — the panel shown for a progress (visible panel 0..2, REQ-0213, REQ-0218)', () => {
  // @unit[narrative-panels]
  it.each([
    [0, 0],
    [0.1, 0],
    [0.29, 0],
    [0.31, 1],
    [0.475, 1],
    [0.64, 1],
    [0.66, 2],
    [0.8, 2],
    [1, 2],
  ])('shows panel %f as index %i', (progress, panel) => {
    expect(shown(progress)).toEqual([panel, true]);
  });

  // @unit[narrative-panels]
  it('shows the same panel with reduced motion, at once and with no fade (REQ-0228 edge)', () => {
    const still = [0, 0.475, 1].map((progress) => narrativeLook(progress, true).visiblePanel);
    expect([still, shown(1)[1]]).toEqual([[0, 1, 2], true]);
  });

  // @unit[narrative-panels]
  it.each(REFUSED)('refuses the progress %f, outside 0..1', (progress) => {
    expect(() => narrativeLook(progress, false)).toThrow(RangeError);
  });
});

describe('narrative-panels — the look of the video at the rest points and between (REQ-0218, D18)', () => {
  // @unit[narrative-panels]
  it('is sharp at panel 1: no mist, no blur, zoom 1, brightness 0.95, saturation 1.1 (progress min)', () => {
    const { mistOpacity, videoLook } = narrativeLook(0, false);
    expect([mistOpacity, videoLook]).toEqual([0, { blurPx: 0, zoom: 1, brightness: 0.95, saturation: 1.1 }]);
  });

  // @unit[narrative-panels]
  it('is sharp at panel 3: depth 1 gives zoom 1.08, brightness 0.7, saturation 0.95 (progress max)', () => {
    const { mistOpacity, videoLook } = narrativeLook(1, false);
    expect([mistOpacity, videoLook.blurPx]).toEqual([0, 0]);
    expect(videoLook.zoom).toBeCloseTo(1.08, 9);
    expect(videoLook.brightness).toBeCloseTo(0.7, 9);
    expect(videoLook.saturation).toBeCloseTo(0.95, 9);
  });

  // @unit[narrative-panels]
  it('ends every glide with the video sharp: no mist and no blur at 0, 0.475 and 1 (REQ-0218 happy)', () => {
    const rest = [0, 0.475, 1].map((progress) => narrativeLook(progress, false));
    expect(rest.map((look) => [look.mistOpacity, look.videoLook.blurPx, look.videoLook.zoom >= 1])).toEqual([
      [0, 0, true],
      [0, 0, true],
      [0, 0, true],
    ]);
  });

  // @unit[narrative-panels]
  it('adds the depth between hand-offs: at 0.5 zoom 1.048, brightness 0.8, saturation 1.01', () => {
    const { videoLook } = narrativeLook(0.5, false);
    expect(videoLook.zoom).toBeCloseTo(1.048, 6);
    expect(videoLook.brightness).toBeCloseTo(0.8, 6);
    expect(videoLook.saturation).toBeCloseTo(1.01, 6);
    expect(videoLook.blurPx).toBe(0);
  });

  // @unit[narrative-panels]
  it('stops deepening at depth 1, from progress 5/6: brightness stays 0.7 at 0.9 and 1', () => {
    const [a, b] = [0.9, 1].map((progress) => narrativeLook(progress, false).videoLook);
    expect(a?.brightness).toBeCloseTo(0.7, 9);
    expect(b?.brightness).toBeCloseTo(0.7, 9);
    expect(a?.zoom).toBeCloseTo(1.08, 9);
  });
});

describe('narrative-panels — the fade around the hand-offs 0.3 and 0.65 (REQ-0218, mist 0..0.65, blur 0..10)', () => {
  // @unit[narrative-panels]
  it.each([0.3, 0.65])('peaks at the hand-off %f: mist 0.65, blur 10 px (max)', (progress) => {
    const { mistOpacity, videoLook } = narrativeLook(progress, false);
    expect(mistOpacity).toBeCloseTo(0.65, 9);
    expect(videoLook.blurPx).toBeCloseTo(10, 9);
  });

  // @unit[narrative-panels]
  it('adds 0.04 of zoom at the hand-off 0.3, on top of the depth 0.36 x 0.08', () => {
    expect(narrativeLook(0.3, false).videoLook.zoom).toBeCloseTo(1 + 0.04 + 0.08 * 0.36, 9);
  });

  // @unit[narrative-panels]
  it.each([0.23, 0.37, 0.58, 0.72])('is over 0.07 away from a hand-off, at %f: no mist, no blur (min)', (progress) => {
    const { mistOpacity, videoLook } = narrativeLook(progress, false);
    const quiet = [Math.abs(mistOpacity) < 1e-9, Math.abs(videoLook.blurPx) < 1e-9];
    expect([...quiet, videoLook.zoom >= 1]).toEqual([true, true, true]);
  });

  // @unit[narrative-panels]
  it.each([0.231, 0.369, 0.581, 0.719])('has some mist, short of the peak, just inside the fade at %f', (progress) => {
    const { mistOpacity } = narrativeLook(progress, false);
    expect([mistOpacity > 0, mistOpacity < 0.65]).toEqual([true, true]);
  });

  // @unit[narrative-panels]
  it('rises smoothly to the hand-off and falls back, the same on both sides', () => {
    const [a, b, c] = [0.25, 0.28, 0.3].map((progress) => narrativeLook(progress, false).mistOpacity);
    const [left, right] = [0.27, 0.33].map((progress) => narrativeLook(progress, false).mistOpacity);
    expect([(a ?? 0) < (b ?? 0), (b ?? 0) < (c ?? 0), left !== 0]).toEqual([true, true, true]);
    expect(left).toBeCloseTo(right ?? Number.NaN, 9);
  });

  // @unit[narrative-panels]
  it.each([0.73, 0.8, 0.95, 1])('has no fade past the last hand-off, at %f', (progress) => {
    const { mistOpacity, videoLook } = narrativeLook(progress, false);
    expect([mistOpacity, videoLook.blurPx, videoLook.zoom >= 1]).toEqual([0, 0, true]);
  });

  // @unit[narrative-panels]
  it('keeps every part of the look inside its range, for every progress in steps of 0.01', () => {
    const looks = Array.from({ length: 101 }, (_unused, i) => narrativeLook(i / 100, false));
    const within = (value: number, min: number, max: number) => value >= min - 1e-9 && value <= max + 1e-9;
    const bad = looks.filter(({ mistOpacity, videoLook: v }) => {
      const parts = [within(mistOpacity, 0, 0.65), within(v.blurPx, 0, 10), within(v.zoom, 1, 1.12)];
      return !parts.every(Boolean) || !within(v.brightness, 0.7, 0.95) || !within(v.saturation, 0.95, 1.1);
    });
    expect([looks.length, bad.length]).toEqual([101, 0]);
  });
});

describe('narrative-panels — reduced motion: no flash, blur or zoom (REQ-0228)', () => {
  // @unit[narrative-panels]
  it.each([0.3, 0.65, 0.2, 0.9])('has no mist, no blur and zoom 1 at %f', (progress) => {
    const normal = narrativeLook(progress, false);
    const { mistOpacity, videoLook } = narrativeLook(progress, true);
    const flat = { blurPx: 0, zoom: 1, brightness: 0.95, saturation: 1.1 };
    expect([mistOpacity, videoLook, normal.videoLook.zoom >= 1]).toEqual([0, flat, true]);
  });
});

describe('narrative-panels — the three panels (REQ-0215, REQ-0213)', () => {
  // @unit[narrative-panels]
  it('renders three panels, the first one visible when the page opens', () => {
    const { tree } = panels(0);
    const mark = (p: Found) => [String(p.el.props['data-panel']), String(p.el.props['data-visible'])];
    expect(panelElements(tree).map(mark)).toEqual([
      ['0', 'true'],
      ['1', 'false'],
      ['2', 'false'],
    ]);
  });

  // @unit[narrative-panels]
  it.each(TEXTS)('shows at progress %f the panel %i with its approved text', (progress, panel, texts) => {
    const { tree } = panels(progress);
    const [current] = visible(tree);
    const read = textOf(current?.el);
    const missing = texts.filter((text) => !read.includes(text));
    expect([visible(tree).length, current?.el.props['data-panel'], missing]).toEqual([1, String(panel), []]);
  });

  // @unit[narrative-panels]
  it('claims no response time, no unmeasured metric and no integration the product lacks (REQ-0255)', () => {
    const { html, tree } = panels(1);
    const claims = /respuesta en|\d+\s*(horas|minutos|segundos)|99\.\d+\s*%|Airtable|HubSpot|Notion/i;
    expect([panelElements(tree).length, claims.test(html)]).toEqual([3, false]);
  });
});

describe('narrative-panels — the controls (REQ-0222, REQ-0223, REQ-0257)', () => {
  // @unit[narrative-panels]
  it('has no button and no link in the first panel (REQ-0222 edge)', () => {
    const { tree } = panels(0);
    expect([panelElements(tree).length, controls(visible(tree)[0]).length]).toEqual([3, 0]);
  });

  // @unit[narrative-panels]
  it.each([
    [0.475, 1],
    [1, 2],
  ])('has one control in panel at progress %f: the down arrow to #captura (REQ-0222 happy)', (progress, panel) => {
    const { tree } = panels(progress);
    const current = visible(tree)[0];
    const [arrow] = controls(current);
    const marks = [controls(current).length, arrow?.el.type, arrow?.el.props.href, current?.el.props['data-panel']];
    expect(marks).toEqual([1, 'a', '#captura', String(panel)]);
  });

  // @unit[narrative-panels]
  it('draws the arrow circular, bottom right, pointing down (REQ-0222 happy)', () => {
    const { tree } = panels(0.475);
    const [arrow] = controls(visible(tree)[0]);
    const classes = String(arrow?.el.props.className ?? '');
    const icon = arrow ? renderToStaticMarkup(arrow.el) : '';
    const marks = [/\brounded-full\b/, /\bbottom-/, /\bright-/].map((pattern) => pattern.test(classes));
    expect([...marks, /lucide-(arrow|chevron)-down/.test(icon)]).toEqual([true, true, true, true]);
  });

  // @unit[narrative-panels]
  it.each([0.475, 1])('emits go captura on a press of the arrow at %f (REQ-0223)', (progress) => {
    const { tree, actions } = panels(progress);
    const [arrow] = controls(visible(tree)[0]);
    const event = fakeEvent();
    (arrow?.el.props.onClick as Handler)?.(event);
    expect([actions, event.preventDefault.mock.calls.length]).toEqual([[{ type: 'go', section: 'captura' }], 1]);
  });
});

describe('narrative-panels — the track (panel track height 380..380 %)', () => {
  // @unit[narrative-panels]
  it('is 380 % of the window high', () => {
    const { tree } = panels(0);
    const [track] = findAll(tree, (el) => el.props['data-panel-track'] !== undefined);
    const style = (track?.el.props.style ?? {}) as Record<string, unknown>;
    expect([Boolean(track), style.height]).toEqual([true, '380vh']);
  });

  // @unit[narrative-panels]
  it.each([0.3, 0.65, 0])('paints the mist overlay with the opacity of the look at %f', (progress) => {
    const { tree } = panels(progress);
    const [mist] = findAll(tree, (el) => el.props['data-mist'] !== undefined);
    const style = (mist?.el.props.style ?? {}) as Record<string, unknown>;
    expect([Boolean(mist), Number(style.opacity)]).toEqual([true, narrativeLook(progress, false).mistOpacity]);
  });

  // @unit[narrative-panels]
  it('paints no mist with reduced motion, even on a hand-off (REQ-0228)', () => {
    const [still] = findAll(panels(0.3, true).tree, (el) => el.props['data-mist'] !== undefined);
    const [normal] = findAll(panels(0.3, false).tree, (el) => el.props['data-mist'] !== undefined);
    const opacity = (found: Found | undefined) => Number((found?.el.props.style as { opacity?: number })?.opacity);
    expect([opacity(still), opacity(normal)]).toEqual([0, 0.65]);
  });
});

// Review finding F1: the three panels are stacked siblings, so a hidden panel painted over the shown one catches the
// press meant for the shown panel's arrow (REQ-0222, REQ-0223). With no browser engine, hit-testing is read from the
// rendered tree. Assumptions: the element carrying data-panel is the positioned full-screen panel, and the three are
// siblings in DOM order; an element takes no pointer event when it or an ancestor is removed from hit-testing (class
// `invisible` or `hidden`, style visibility hidden or display none, the `hidden` or `inert` attribute), else the
// nearest of itself and its ancestors that sets pointer events decides (class pointer-events-none or -auto, style
// pointerEvents), else it takes them; a panel's stacking order is its z-index (style zIndex, class z-N, -z-N or z-[N],
// else 0), a later sibling painting over an earlier one of equal z-index. Any of the fixes the review names passes:
// pointer-events-none or invisible on every hidden panel, or a z-index putting the shown panel on top.
describe('narrative-panels — only the shown panel takes a press (REQ-0222, REQ-0223, finding F1)', () => {
  const classesOf = (el: Element) => {
    const names = String(el.props.className ?? '');
    return names.split(/\s+/).filter(Boolean);
  };
  const styleOf = (el: Element) => (el.props.style ?? {}) as Record<string, unknown>;
  const isSet = (value: unknown) => value !== undefined && value !== null && value !== false;

  function outOfHitTesting(el: Element): boolean {
    const classes = classesOf(el);
    const style = styleOf(el);
    const byClass = classes.includes('invisible') || classes.includes('hidden');
    const byStyle = style.visibility === 'hidden' || style.display === 'none';
    return byClass || byStyle || isSet(el.props.hidden) || isSet(el.props.inert);
  }

  function ownPointerEvents(el: Element): 'none' | 'auto' | undefined {
    const classes = classesOf(el);
    const style = styleOf(el);
    if (style.pointerEvents === 'none' || classes.includes('pointer-events-none')) return 'none';
    if (style.pointerEvents !== undefined || classes.includes('pointer-events-auto')) return 'auto';
    return undefined;
  }

  function takesPointer({ el, ancestors }: Found): boolean {
    const chain = [el, ...[...ancestors].reverse()];
    if (chain.some(outOfHitTesting)) return false;
    return chain.map(ownPointerEvents).find((said) => said !== undefined) !== 'none';
  }

  /** Whether any element of the panel, itself or inside it, takes pointer events. */
  function catchesPresses(panel: Found): boolean {
    const hits: boolean[] = [];
    walk(panel.el, (found) => void hits.push(takesPointer(found)), panel.ancestors);
    return hits.some(Boolean);
  }

  function zIndexOf(el: Element): number {
    const { zIndex } = styleOf(el);
    if (typeof zIndex === 'number') return zIndex;
    if (typeof zIndex === 'string' && /^-?\d+$/.test(zIndex)) return Number(zIndex);
    for (const name of classesOf(el)) {
      const match = /^(-?)z-(?:(\d+)|\[(-?\d+)\])$/.exec(name);
      if (match) return Number(match[2] ?? match[3]) * (match[1] === '-' ? -1 : 1);
    }
    return 0;
  }

  /** The panel at index `hiddenAt` is painted under the one at `shownAt`. */
  function paintedUnder(all: Found[], hiddenAt: number, shownAt: number): boolean {
    const [hiddenZ, shownZ] = [all[hiddenAt], all[shownAt]].map((p) => (p ? zIndexOf(p.el) : 0));
    return (hiddenZ ?? 0) < (shownZ ?? 0) || (hiddenZ === shownZ && hiddenAt < shownAt);
  }

  // @unit[narrative-panels]
  it.each([0, 0.475, 1])('lets no hidden panel over the shown one catch a press, at progress %f', (progress) => {
    const all = panelElements(panels(progress).tree);
    const shownAt = all.findIndex((p) => String(p.el.props['data-visible']) === 'true');
    const catching = all
      .filter((panel, at) => at !== shownAt && catchesPresses(panel) && !paintedUnder(all, at, shownAt))
      .map((panel) => String(panel.el.props['data-panel']));
    expect([all.length, shownAt >= 0, catching]).toEqual([3, true, []]);
  });

  // @unit[narrative-panels]
  it.each([0.475, 1])('keeps the arrow of the shown panel pressable, at progress %f', (progress) => {
    const { tree } = panels(progress);
    const [current] = visible(tree);
    const inCurrent = (found: Found) => current !== undefined && found.ancestors.includes(current.el);
    const arrows = findAll(tree, isControl).filter(inCurrent);
    const [arrow] = arrows;
    const pressable = arrow ? takesPointer(arrow) : false;
    expect([arrows.length, arrow?.el.props.href, pressable]).toEqual([1, '#captura', true]);
  });
});

describe('narrative-panels — nothing the visitor wrote reaches it (threat capture T and E)', () => {
  // @unit[narrative-panels] @security[input-validation]
  it('renders its texts as React text, never through dangerouslySetInnerHTML', () => {
    const { tree } = panels(0.475);
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([panelElements(tree).length, unsafe]).toEqual([3, 0]);
  });
});
