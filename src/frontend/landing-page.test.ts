// @unit[landing-page]
// Unit tests of landing-page (docs/design/frontend.md, "Page and presentation", D24, D31 and ADR-0020), written
// before the code. Requirements: REQ-0208, REQ-0214 (one page in the approved order), REQ-0210, REQ-0234 (four
// section anchors, nothing added to the services), REQ-0212, REQ-0221, REQ-0223, REQ-0235 (every link goes through
// the scroller), REQ-0030, REQ-0131, REQ-0191 (the inquiry is in the page from the load), REQ-0209, REQ-0211,
// REQ-0216, REQ-0217 (the video behind, the plain background without it, only the site's own resources),
// REQ-0228, REQ-0229, REQ-0230 (reduced motion read at load and on change), REQ-0231, REQ-0233 (palette and system
// fonts), REQ-0241, REQ-0242, REQ-0243 (the menu locks, unlocks and goes), REQ-0227 (the scroller reads the
// inquiry's busy flag), REQ-0244, REQ-0245 (the presentation never touches the inquiry and calls no service),
// REQ-0260, REQ-0266, REQ-0267 (the presentation's events: a start at creation, one end or error, 1 or 2 events,
// no personal data, never awaited). Ranges: section anchors 4..4, presentation events per page load 1..2, panel
// progress 0..1. Interface capture crosses the trust boundary (input-validation).
//
// Assumptions: the unit is `createLandingPage(deps)`, whose controller holds the view state, and the component
// `LandingPage({controller})`, which renders it (the stub's signature). The creation does three things, in this
// order: it records presentacion start, reads `matchMedia('(prefers-reduced-motion: reduce)')`, and attaches the
// scroller with `{reducedMotion, inquiryBusy}` (effects do not run on the server, so the attach is not an effect);
// it subscribes to the scroller's progress and to the media query's `change`. The year is read from `now()` (the
// tests use a date in the middle of a year, whatever the time zone). `act` takes a NavAction: `go` asks the scroller
// to go to its section and, when the menu is open, first closes it and asks to unlock; with the menu closed it asks
// for nothing else, and `menu-close` with the menu already closed asks for nothing at all (no unlock either). A
// subscriber is told of every change of the preference and hears nothing after it unsubscribes. `reportVideo` is the video's first outcome; later ones are dropped. A rendered anchor with an
// internal href has an `onClick` that calls `preventDefault` and ends in `act({type: 'go', ...})` (the units' own
// behaviour is tested in their files; this file tests the wiring). The capture controller is the real one over
// doubles, with the `isBusy()` of the design. The markup is read as text and through the tree probe.
import { readFileSync } from 'node:fs';
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCaptureController } from './capture-app';
import type { OutcomeCode, TelemetryFlow, TelemetryPhase } from './flow-telemetry';
import {
  createLandingPage,
  LandingPage,
  SECTION_IDS,
  type MediaQueryListLike,
  type NavAction,
  type SectionId,
} from './landing-page';
import type { PageScroller, ScrollRequest } from './page-scroller';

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

function plain(html: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
  const unescaped = html.replace(/&(amp|lt|gt|quot|#x27);/g, (_all, name: string) => entities[name] as string);
  const untagged = unescaped.replace(/<[^>]*>/g, ' ');
  return untagged.replace(/\s+/g, ' ').trim();
}
// ---- end of the tree probe ----

const QUERY = '(prefers-reduced-motion: reduce)';
const MID_2031 = Date.UTC(2031, 5, 15, 12, 0, 0);
const MID_2026 = Date.UTC(2026, 5, 15, 12, 0, 0);
const settle = async () => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};

type RecordCall = [TelemetryFlow, TelemetryPhase, OutcomeCode | undefined, string | undefined];

interface Options {
  reduced?: boolean;
  record?: (...args: unknown[]) => unknown;
  now?: number;
  progress?: number;
  failAttach?: boolean;
}

function page(options: Options = {}) {
  const order: string[] = [];
  const calls: RecordCall[] = [];
  const telemetry = {
    record: vi.fn((flow: TelemetryFlow, phase: TelemetryPhase, outcome?: OutcomeCode, key?: string) => {
      order.push('record');
      calls.push([flow, phase, outcome, key]);
      return options.record?.(flow, phase, outcome, key) as void;
    }),
  };
  const sessions = vi.fn();
  const send = vi.fn();
  const capture = createCaptureController({
    createVoiceSession: sessions as never,
    leadClient: { send },
    telemetry: { record: vi.fn() },
  });
  const act = vi.spyOn(capture, 'act');
  const dispatch = vi.spyOn(capture, 'dispatch');
  const requests: ScrollRequest[] = [];
  const progressListeners: ((progress: number) => void)[] = [];
  let progress = options.progress ?? 0;
  let busyReader: () => boolean = () => false;
  const attach = vi.fn((attached: { reducedMotion: boolean; inquiryBusy: () => boolean }) => {
    order.push('attach');
    busyReader = attached.inquiryBusy;
  });
  const scroller: PageScroller = {
    attach,
    request: vi.fn((request: ScrollRequest) => void requests.push(request)),
    setReducedMotion: vi.fn(),
    getProgress: () => progress,
    subscribe: vi.fn((listener: (value: number) => void) => {
      progressListeners.push(listener);
      return () => void progressListeners.splice(progressListeners.indexOf(listener), 1);
    }),
    dispose: vi.fn(),
  };
  const changeListeners: ((event: { matches: boolean }) => void)[] = [];
  const queries: string[] = [];
  const list: MediaQueryListLike = {
    matches: options.reduced ?? false,
    addEventListener: (_type, listener) => void changeListeners.push(listener),
    removeEventListener: (_type, listener) => void changeListeners.splice(changeListeners.indexOf(listener), 1),
  };
  const matchMedia = vi.fn((query: string) => {
    order.push('matchMedia');
    queries.push(query);
    return list;
  });
  const controller = createLandingPage({
    capture,
    telemetry,
    scroller,
    matchMedia,
    now: () => options.now ?? MID_2031,
  });
  const eventName = ([flow, phase, outcome]: RecordCall) => [flow, phase, outcome].filter(Boolean).join(':');
  const events = () => calls.map(eventName);
  return {
    controller,
    capture,
    telemetry,
    calls,
    events,
    order,
    scroller,
    requests,
    attach,
    queries,
    matchMedia,
    busy: () => busyReader(),
    changeMedia: (matches: boolean) => changeListeners.slice().forEach((listener) => listener({ matches })),
    setProgress: (value: number) => {
      progress = value;
      progressListeners.slice().forEach((listener) => listener(value));
    },
    inquiryCalls: () => [act.mock.calls.length, dispatch.mock.calls.length],
    sessions,
    send,
    html: () => renderToStaticMarkup(createElement(LandingPage, { controller })),
    probe: () => render(createElement(LandingPage, { controller })),
  };
}

const IDS: SectionId[] = ['inicio', 'captura', 'ventajas', 'preguntas'];
const go = (section: SectionId): NavAction => ({ type: 'go', section });
const OPEN: NavAction = { type: 'menu-open' };
const CLOSE: NavAction = { type: 'menu-close' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('landing-page — the presentation flow, 1 or 2 events per load (REQ-0260, REQ-0266, REQ-0267, ADR-0020)', () => {
  // @unit[landing-page]
  it('records presentacion start once, when it is created and before anything is rendered (REQ-0260 happy)', () => {
    const p = page();
    expect([p.events(), p.calls[0]?.[2], p.calls[0]?.[3]]).toEqual([['presentacion:start'], undefined, undefined]);
  });

  // @unit[landing-page]
  it('records the start before it reads the preference or attaches the scroller: before anything can be typed', () => {
    const p = page();
    expect([p.order[0], p.order.indexOf('record') < p.order.indexOf('attach')]).toEqual(['record', true]);
  });

  // @unit[landing-page]
  it('records end when the video plays (REQ-0260 happy)', () => {
    const p = page();
    p.controller.reportVideo({ kind: 'playing' });
    expect(p.events()).toEqual(['presentacion:start', 'presentacion:end']);
  });

  // @unit[landing-page]
  it.each(['video_unavailable', 'autoplay_blocked'] as const)('records error %s when the video fails', (code) => {
    const p = page();
    p.controller.reportVideo({ kind: 'failed', code });
    expect(p.events()).toEqual(['presentacion:start', `presentacion:error:${code}`]);
  });

  // @unit[landing-page]
  it('drops a later outcome: the attempt is closed, so a load emits 2 events at most (ADR-0020 edge)', () => {
    const p = page();
    p.controller.reportVideo({ kind: 'failed', code: 'autoplay_blocked' });
    p.controller.reportVideo({ kind: 'playing' });
    p.controller.reportVideo({ kind: 'failed', code: 'video_unavailable' });
    expect(p.events()).toEqual(['presentacion:start', 'presentacion:error:autoplay_blocked']);
  });

  // @unit[landing-page]
  it('records end at once with reduced motion at load, the video being held paused on purpose (REQ-0228)', () => {
    const p = page({ reduced: true });
    expect(p.events()).toEqual(['presentacion:start', 'presentacion:end']);
  });

  // @unit[landing-page]
  it('records nothing more after the end of a reduced-motion load, whatever the video says', () => {
    const p = page({ reduced: true });
    p.controller.reportVideo({ kind: 'playing' });
    p.controller.reportVideo({ kind: 'failed', code: 'video_unavailable' });
    expect(p.events()).toEqual(['presentacion:start', 'presentacion:end']);
  });

  // @unit[landing-page]
  it('records nothing for navigation, the menu, a change of preference or the page progress (REQ-0260)', () => {
    const p = page();
    p.controller.act(OPEN);
    p.controller.act(go('ventajas'));
    p.controller.act(OPEN);
    p.controller.act(CLOSE);
    p.changeMedia(true);
    p.setProgress(0.5);
    expect(p.events()).toEqual(['presentacion:start']);
  });

  // @unit[landing-page]
  it('carries only the flow, the phase and the code: no value of the inquiry (REQ-0266)', () => {
    const p = page();
    p.capture.dispatch({ type: 'field-typed', field: 'name', value: 'Ana López' } as never);
    p.controller.reportVideo({ kind: 'failed', code: 'video_unavailable' });
    const arguments_ = p.telemetry.record.mock.calls.map((args) => args.length);
    expect([p.events(), arguments_.every((count) => count <= 3), JSON.stringify(p.calls).includes('Ana')]).toEqual([
      ['presentacion:start', 'presentacion:error:video_unavailable'],
      true,
      false,
    ]);
  });

  // @unit[landing-page]
  it('is created, and reports a video outcome, when the sink throws on every record (REQ-0267)', () => {
    const p = page({
      record: () => {
        throw new Error('sink down');
      },
    });
    p.controller.reportVideo({ kind: 'playing' });
    expect([p.calls.length, p.controller.getState().menuOpen]).toEqual([2, false]);
  });

  // @unit[landing-page]
  it('does not wait for a sink that never answers: the state is there at once (REQ-0267)', () => {
    const p = page({ record: () => new Promise(() => undefined) });
    p.controller.act(OPEN);
    p.controller.reportVideo({ kind: 'playing' });
    expect([p.controller.getState().menuOpen, p.calls.length]).toEqual([true, 2]);
  });
});

describe('landing-page — reduced motion, read at load and on change (REQ-0228, REQ-0229, REQ-0230)', () => {
  // @unit[landing-page]
  it('asks the browser for (prefers-reduced-motion: reduce), once, and reads it into the state', () => {
    const still = page({ reduced: true });
    const normal = page({ reduced: false });
    const asked = [still.queries, normal.queries];
    const read = [still.controller.getState().reducedMotion, normal.controller.getState().reducedMotion];
    expect([asked, read]).toEqual([
      [[QUERY], [QUERY]],
      [true, false],
    ]);
  });

  // @unit[landing-page]
  it('follows a change of the preference, tells the scroller and its subscribers, both ways', () => {
    const p = page();
    const listener = vi.fn();
    p.controller.subscribe(listener);
    p.changeMedia(true);
    const on = [p.controller.getState().reducedMotion, listener.mock.calls.length > 0];
    p.changeMedia(false);
    const told = vi.mocked(p.scroller.setReducedMotion).mock.calls;
    expect([on, p.controller.getState().reducedMotion, told]).toEqual([[true, true], false, [[true], [false]]]);
  });

  // @unit[landing-page]
  it('re-renders on a change without touching the inquiry or restarting anything (REQ-0230)', () => {
    const p = page();
    const before = p.capture.getState();
    p.changeMedia(true);
    p.changeMedia(false);
    expect([p.capture.getState() === before, p.inquiryCalls(), p.attach.mock.calls.length, p.events()]).toEqual([
      true,
      [0, 0],
      1,
      ['presentacion:start'],
    ]);
  });

  // @unit[landing-page]
  it('stops listening for the preference to the one who unsubscribes from the page', () => {
    const p = page();
    const listener = vi.fn();
    const stop = p.controller.subscribe(listener);
    p.changeMedia(true);
    const heard = listener.mock.calls.length;
    stop();
    p.changeMedia(false);
    expect([heard > 0, listener.mock.calls.length]).toEqual([true, heard]);
  });

  // @unit[landing-page]
  it('hands the preference down as still: the page differs, and has no animation of its own (REQ-0228)', () => {
    const normal = page({ reduced: false }).html();
    const still = page({ reduced: true }).html();
    const animated = /animation:|class="[^"]*\banimate-/.test(still);
    expect([normal === still, animated]).toEqual([false, false]);
  });
});

describe('landing-page — the scroller and the inquiry (REQ-0227, REQ-0244, REQ-0245)', () => {
  // @unit[landing-page]
  it('attaches the scroller once, with the preference read at load', () => {
    const normal = page({ reduced: false });
    const still = page({ reduced: true });
    const readAtLoad = (attach: typeof normal.attach) => attach.mock.calls.map(([attached]) => attached.reducedMotion);
    expect([readAtLoad(normal.attach), readAtLoad(still.attach)]).toEqual([[false], [true]]);
  });

  // @unit[landing-page]
  it('gives the scroller a reader of the inquiry that is busy exactly while voice starts or runs, or a send is pending', async () => {
    const p = page();
    const rest = p.busy();
    await p.capture.act({ type: 'mic-pressed' });
    await settle();
    const starting = p.busy();
    p.capture.dispatch({ type: 'voice-ready', generation: 1 } as never);
    expect([rest, starting, p.busy(), p.busy() === p.capture.isBusy()]).toEqual([false, true, true, true]);
  });

  // @unit[landing-page]
  it('reports the panel progress it is told, notifies its subscribers, and starts from the scroller own (0..1)', () => {
    const p = page({ progress: 0.25 });
    const listener = vi.fn();
    p.controller.subscribe(listener);
    const start = p.controller.getState().panelProgress;
    p.setProgress(0.475);
    const middle = p.controller.getState().panelProgress;
    p.setProgress(1);
    const end = p.controller.getState().panelProgress;
    expect([start, middle, end, listener.mock.calls.length > 0]).toEqual([0.25, 0.475, 1, true]);
  });

  // @unit[landing-page]
  it.each([
    [MID_2031, 2031],
    [MID_2026, 2026],
  ])('reads the year of the footer from its clock: %i is %i', (now, year) => {
    expect(page({ now }).controller.getState().year).toBe(year);
  });

  // @unit[landing-page]
  it('never calls act or dispatch of the inquiry, nor starts a voice session, nor posts: render, menu, go, video (REQ-0244, REQ-0245)', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const p = page();
    const before = p.capture.getState();
    const rendered = p.html();
    p.controller.act(OPEN);
    p.controller.act(go('captura'));
    p.controller.act(go('inicio'));
    p.controller.reportVideo({ kind: 'failed', code: 'video_unavailable' });
    p.changeMedia(true);
    p.setProgress(0.5);
    p.html();
    expect([
      rendered.includes('id="captura"'),
      p.requests,
      p.events(),
      p.inquiryCalls(),
      p.sessions.mock.calls.length,
      p.send.mock.calls.length,
      fetchSpy.mock.calls.length,
      p.capture.getState() === before,
    ]).toEqual([
      true,
      [{ kind: 'lock' }, { kind: 'unlock' }, { kind: 'go', section: 'captura' }, { kind: 'go', section: 'inicio' }],
      ['presentacion:start', 'presentacion:error:video_unavailable'],
      [0, 0],
      0,
      0,
      0,
      true,
    ]);
  });
});

describe('landing-page — the menu (REQ-0241, REQ-0242, REQ-0243)', () => {
  // @unit[landing-page]
  it('opens the menu and asks the scroller to lock (REQ-0241 happy)', () => {
    const p = page();
    p.controller.act(OPEN);
    expect([p.controller.getState().menuOpen, p.requests]).toEqual([true, [{ kind: 'lock' }]]);
  });

  // @unit[landing-page]
  it('closes the menu where the page was and asks the scroller to unlock, with no go (REQ-0242 happy)', () => {
    const p = page();
    p.controller.act(OPEN);
    p.controller.act(CLOSE);
    expect([p.controller.getState().menuOpen, p.requests]).toEqual([false, [{ kind: 'lock' }, { kind: 'unlock' }]]);
  });

  // @unit[landing-page]
  it('goes from the menu in order: closes it, unlocks, then asks for the section (REQ-0243 happy)', () => {
    const p = page();
    p.controller.act(OPEN);
    const menuAtGo: boolean[] = [];
    p.scroller.request = vi.fn((request: ScrollRequest) => {
      p.requests.push(request);
      if (request.kind === 'go') menuAtGo.push(p.controller.getState().menuOpen);
    });
    p.controller.act(go('preguntas'));
    expect([p.requests, menuAtGo, p.controller.getState().menuOpen]).toEqual([
      [{ kind: 'lock' }, { kind: 'unlock' }, { kind: 'go', section: 'preguntas' }],
      [false],
      false,
    ]);
  });

  // @unit[landing-page]
  it.each(IDS)('asks the scroller to go to %s, as a request of its own with the menu closed', (section) => {
    const p = page();
    p.controller.act(go(section));
    const locked = p.requests.some((request) => request.kind === 'lock');
    expect([p.requests.at(-1), locked, p.controller.getState().menuOpen]).toEqual([
      { kind: 'go', section },
      false,
      false,
    ]);
  });

  // @unit[landing-page]
  it('asks nothing of the scroller to close a menu that is not open', () => {
    const p = page();
    p.controller.act(CLOSE);
    const asked = [...p.requests];
    p.controller.act(OPEN);
    expect([p.controller.getState().menuOpen, asked, p.requests]).toEqual([true, [], [{ kind: 'lock' }]]);
  });

  // @unit[landing-page]
  it('tells its subscribers when the menu opens and closes, and not after they unsubscribe', () => {
    const p = page();
    const listener = vi.fn();
    const stop = p.controller.subscribe(listener);
    p.controller.act(OPEN);
    p.controller.act(CLOSE);
    const told = listener.mock.calls.length;
    stop();
    p.controller.act(OPEN);
    expect([told >= 2, listener.mock.calls.length]).toEqual([true, told]);
  });
});

describe('landing-page — the page in its approved order (REQ-0208, REQ-0214, REQ-0234; anchors 4..4)', () => {
  // @unit[landing-page]
  it('exposes exactly the four section anchors, in the page order (anchor count 4..4)', () => {
    expect([SECTION_IDS.length, [...SECTION_IDS]]).toEqual([4, IDS]);
  });

  // @unit[landing-page]
  it('has each of the four ids exactly once, with the menu closed and open (REQ-0234 happy)', () => {
    const p = page();
    const closed = IDS.map((id) => p.html().split(`id="${id}"`).length - 1);
    p.controller.act(OPEN);
    const open = IDS.map((id) => p.html().split(`id="${id}"`).length - 1);
    expect([closed, open]).toEqual([
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ]);
  });

  // @unit[landing-page]
  it('puts the video, then inicio, captura, ventajas, preguntas and the footer in that order, inside main (REQ-0214 happy)', () => {
    const html = page().html();
    const needles = ['<main', '<video', 'id="inicio"', 'id="captura"', 'id="ventajas"', 'id="preguntas"', '<footer'];
    const marks = needles.map((needle) => html.indexOf(needle));
    const ordered = marks.every((mark, i) => mark >= 0 && (i === 0 || mark > (marks[i - 1] ?? 0)));
    expect([ordered, html.includes('</main>')]).toEqual([true, true]);
  });

  // @unit[landing-page]
  it('is one page with a single main and no second page or route (REQ-0208)', () => {
    const html = page().html();
    expect([html.split('<main').length - 1, html.split('<footer').length - 1]).toEqual([1, 1]);
  });

  // @unit[landing-page]
  it('renders the inquiry inside captura from the load: DATOS DE CONTACTO, the title, no route to choose (REQ-0030, REQ-0131)', () => {
    const html = page().html();
    const inquiry = html.slice(html.indexOf('id="captura"'), html.indexOf('id="ventajas"'));
    const heading = plain(inquiry).includes('Captura inteligente');
    expect([inquiry.includes('DATOS DE CONTACTO'), heading]).toEqual([true, true]);
  });

  // @unit[landing-page]
  it('shows the presentation around it: the panels, the advantages, the questions and the footer texts', () => {
    const text = plain(page().html());
    const expected = ['TBO STUDIO', 'ESTA WEB AHORA ESCUCHA.', 'Preguntas frecuentes', 'GitHub'];
    expect(expected.filter((fragment) => !text.includes(fragment))).toEqual([]);
  });

  // @unit[landing-page]
  it('shows the full-screen menu only while it is open, as a dialog outside the order of sections (REQ-0240, REQ-0241)', () => {
    const p = page();
    const closed = p.html().includes('role="dialog"');
    p.controller.act(OPEN);
    const open = p.html().includes('role="dialog"');
    p.controller.act(CLOSE);
    expect([closed, open, p.html().includes('role="dialog"')]).toEqual([false, true, false]);
  });
});

describe('landing-page — every link, and what the page loads (REQ-0234, REQ-0211, REQ-0217, REQ-0233)', () => {
  const clean = (href: string | undefined) => (href ?? '').replace(/&amp;/g, '&');
  const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((match) => clean(match[1]));
  const GITHUB = /^https:\/\/github\.com\//;

  // @unit[landing-page]
  it('points its internal links only at the four anchors, and reaches all four (REQ-0234 happy)', () => {
    const p = page();
    const internal = (html: string) => hrefs(html).filter((href) => href.startsWith('#'));
    const closed = internal(p.html());
    p.controller.act(OPEN);
    const open = internal(p.html());
    const known = new Set(['#inicio', '#captura', '#ventajas', '#preguntas']);
    const closedKnown = closed.every((href) => known.has(href));
    const openKnown = open.every((href) => known.has(href));
    expect([closedKnown, openKnown, new Set(closed).size, new Set(open).size]).toEqual([true, true, 4, 4]);
  });

  // @unit[landing-page]
  it('has no other link than the four anchors and the two of GitHub (REQ-0234, REQ-0256)', () => {
    const all = hrefs(page().html());
    const others = all.filter((href) => !href.startsWith('#') && !GITHUB.test(href));
    expect([others, all.filter((href) => GITHUB.test(href)).length]).toEqual([[], 2]);
  });

  // @unit[landing-page]
  it('loads nothing from outside the site: every source is a site path, no stylesheet, font or script (REQ-0211, REQ-0233)', () => {
    const html = page().html();
    const sources = [...html.matchAll(/\b(?:src|poster)="([^"]*)"/g)].map((match) => match[1] ?? '');
    const remoteTag = /<(?:link|script)\b[^>]*(?:href|src)="(?:https?:)?\/\//.test(html);
    const remoteCss = /@import|url\(\s*["']?(?:https?:)?\/\//.test(html);
    const remote = remoteTag || remoteCss;
    const siteOnly = sources.every((source) => source.startsWith('/') && !source.startsWith('//'));
    expect([sources.length > 0, siteOnly, remote]).toEqual([true, true, false]);
  });

  // @unit[landing-page]
  it('sets the theme on the page itself: #0D1722 behind, #EAF1F5 text, the Helvetica stack, no font downloaded (REQ-0231, REQ-0233)', () => {
    const markup = page().html();
    const html = plain(markup) + markup.replace(/&quot;/g, '"');
    const lower = html.toLowerCase();
    const stack = html.includes('"Helvetica Neue", Helvetica, Arial, sans-serif');
    expect([lower.includes('#0d1722'), lower.includes('#eaf1f5'), stack]).toEqual([true, true, true]);
    expect(/@font-face|fonts\.(googleapis|gstatic)\.com/.test(html)).toBe(false);
  });

  // @unit[landing-page]
  it('shows every text, link and field the same whatever happens to the video (REQ-0209, REQ-0217)', () => {
    const p = page();
    const before = p.html();
    p.controller.reportVideo({ kind: 'failed', code: 'video_unavailable' });
    p.controller.reportVideo({ kind: 'failed', code: 'autoplay_blocked' });
    const after = p.html();
    const hasForm = plain(before).includes('DATOS DE CONTACTO');
    expect([hasForm, after === before, hrefs(after).length > 0]).toEqual([true, true, true]);
  });
});

describe('landing-page — links go through the scroller (REQ-0212, REQ-0221, REQ-0223, REQ-0235, REQ-0243)', () => {
  const internalLinks = (tree: ReactNode) =>
    findAll(tree, (el) => el.type === 'a' && /^#(inicio|captura|ventajas|preguntas)$/.test(String(el.props.href)));
  const press = (element: Element) => {
    const event = { preventDefault: vi.fn() };
    (element.props.onClick as ((event: unknown) => void) | undefined)?.(event);
    return event;
  };

  // @unit[landing-page]
  it('has a press handler on every internal link: it prevents the jump and asks the scroller for its section (REQ-0235 happy)', () => {
    const p = page();
    const { tree } = p.probe();
    const links = internalLinks(tree);
    const outcome = links.map(({ el }) => {
      const before = p.requests.length;
      const event = press(el);
      const asked = p.requests.slice(before).at(-1);
      return [event.preventDefault.mock.calls.length > 0, asked];
    });
    const wanted = links.map(({ el }) => [true, { kind: 'go', section: String(el.props.href).slice(1) }]);
    expect([links.length >= 6, outcome]).toEqual([true, wanted]);
  });

  // @unit[landing-page]
  it('goes from a link of the open menu: closes it, unlocks, then asks for the section (REQ-0243)', () => {
    const p = page();
    p.controller.act(OPEN);
    const { tree } = p.probe();
    const dialog = findAll(tree, (el) => el.props.role === 'dialog')[0];
    const links = internalLinks(dialog?.el.props.children as ReactNode);
    const inside = links.find(({ el }) => el.props.href === '#ventajas');
    if (inside) press(inside.el);
    expect([inside !== undefined, p.requests, p.controller.getState().menuOpen]).toEqual([
      true,
      [{ kind: 'lock' }, { kind: 'unlock' }, { kind: 'go', section: 'ventajas' }],
      false,
    ]);
  });

  // @unit[landing-page]
  it('presses nothing of the inquiry when a link is pressed (REQ-0244)', () => {
    const p = page();
    const { tree } = p.probe();
    const links = internalLinks(tree);
    links.forEach(({ el }) => press(el));
    expect([links.length >= 6, p.requests.length, p.inquiryCalls()]).toEqual([true, links.length, [0, 0]]);
  });
});

describe('landing-page — what the visitor wrote never reaches the page as markup (threat capture T and E)', () => {
  // @unit[landing-page] @security[input-validation]
  it('renders a hostile name as text: no tag of the visitor reaches the markup, no event in a record', () => {
    const p = page();
    const hostile = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    p.capture.dispatch({ type: 'field-typed', field: 'name', value: hostile } as never);
    const html = p.html();
    p.controller.reportVideo({ kind: 'playing' });
    expect([
      html.includes('id="captura"') && html.includes('DATOS DE CONTACTO'),
      html.includes('<img src=x'),
      html.includes('<script>alert'),
      p.events(),
      JSON.stringify(p.calls).includes('alert'),
    ]).toEqual([true, false, false, ['presentacion:start', 'presentacion:end'], false]);
  });
});

describe('landing-page — stacking over advantages and system font on body (#51)', () => {
  const zIndexOf = (className: unknown): number => {
    const match = typeof className === 'string' ? /\bz-(\d+)\b/.exec(className) : null;
    return match ? Number(match[1]) : 0;
  };

  // @unit[landing-page]
  it('paints #captura above #ventajas so an open glass-select listbox is never covered by #ventajas', () => {
    const { tree } = page().probe();
    const captura = findAll(tree, (el) => el.type === 'section' && el.props.id === 'captura')[0];
    const ventajas = findAll(tree, (el) => el.type === 'section' && el.props.id === 'ventajas')[0];
    expect(zIndexOf(captura?.el.props.className)).toBeGreaterThan(zIndexOf(ventajas?.el.props.className));
  });

  // @unit[landing-page]
  it('sets the approved system font stack on body in src/index.css (REQ-0233)', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    expect(css).toMatch(/body[\s\S]*font-family:\s*"Helvetica Neue",\s*Helvetica,\s*Arial,\s*sans-serif/);
  });
});
