/**
 * The product the software-level tests (st/) reach from outside (docs/verification-plan.md, software
 * section). Not a test file: it matches none of the suites' test_files.
 *
 * It reuses, unchanged, the world of the integration tests (it/support/world.ts): the three
 * components wired as their composition roots wire them, and every external actor of the
 * architecture as the double it declares — the visitor and the browser's microphone and speakers
 * (capture), Gemini Live (voice-channel), the Gemini token source (token-source), the lead webhook
 * (validated-delivery), Loki (token-logs, lead-logs) and the Faro collector (browser-events). A test
 * acts and observes only there, with two exceptions, both for the option selector and forced by the
 * stack having no DOM:
 * - operateSelector imports the option selector's own rule, nextSelectView (src/frontend/glass-select),
 *   and computes the selector's view itself; the tests that use it (REQ-0047, REQ-0048, REQ-0051 and
 *   the first two of REQ-0056) check that unit rule, already covered by src/frontend/glass-select.test.ts,
 *   not the selector the page renders.
 * - livePage evaluates the page's own component tree (CaptureApp, the component src/main.tsx
 *   mounts) with a minimal hooks dispatcher in place of react-dom, so a test can press the page's own
 *   selector and read the options, order and highlight it renders (REQ-0052, REQ-0056).
 * Apart from these, a test never calls a unit or reads a module of the product.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The software runs in the Node test environment the stack provides (Vitest; no DOM): what the
 *   visitor sees is the page CaptureApp renders, and what the visitor does goes through the
 *   controller, as the screens' onAction does (it/support/world.ts).
 * - Test data, not expectations: the world's brief, keys and credential windows; the decoy values
 *   of the security suite below.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as React from 'react';
import { createElement, Fragment, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, vi } from 'vitest';
import { CaptureApp } from '../../src/frontend/capture-app';
import { nextSelectView, type SelectInput, type SelectView } from '../../src/frontend/glass-select';
import type { JourneyState } from '../../src/frontend/journey-reducer';
import {
  createLandingPage,
  LandingPage,
  type LandingPageController,
  type SectionId,
} from '../../src/frontend/landing-page';
import {
  createPageScroller,
  type ScrollPort,
  type TouchEventLike,
  type WheelEventLike,
} from '../../src/frontend/page-scroller';
import {
  ASSISTANT_AUDIO,
  BRIEF,
  createBrowserNetwork,
  createFaroSink,
  createFrontend,
  createScriptedAudio,
  createScriptedGeminiLive,
  createScriptedMotion,
  createScriptedVideo,
  createTelemetry,
  installOutside,
  LAYOUT,
  openBrowser,
  openWorld,
  page,
  scriptedVisitor,
  serveBackends,
  settle,
  startBackends,
  tearDown,
  waitForState,
  WEBHOOK_URL,
  type Backends,
  type ScriptedMotion,
  type ScriptedSession,
  type ScriptedVideo,
  type SinkMode,
  type VideoScript,
  type World,
} from '../../it/support/world';

export * from '../../it/support/world';

let backends: Backends | undefined;

/**
 * Cold-starts both functions once per test file, outside every test (their modules and SDKs load
 * there), and undoes the outside after each test.
 */
export function useProduct(settings: Record<string, string | undefined> = {}): void {
  beforeAll(async () => {
    backends = await startBackends(settings);
  });
  afterEach(tearDown);
  afterEach(() => void vi.useRealTimers()); // openSite runs the page on a fake clock
}

const started = (): Backends => {
  if (backends === undefined) throw new Error('useProduct() was not called in this test file');
  return backends;
};

/** A fresh page load of the whole product. */
export const open = (faroMode: SinkMode = 'available'): World => openWorld(started(), { faroMode });

/**
 * The whole product with the browser's network in the test's hands: `serve` answers each request of
 * the page, and may hand it on to the functions with `forward` (e.g. a server that never answers).
 */
export function openWith(
  serve: (
    path: string,
    request: Request,
    forward: (path: string, request: Request) => Promise<Response>,
  ) => Promise<Response>,
  faroMode: SinkMode = 'available',
): World {
  const outside = installOutside();
  const forward = serveBackends(started());
  return { ...openBrowser((path, request) => serve(path, request, forward), { faroMode }), outside };
}

/** A visitor past the contact step, on Correo Corporativo. */
export async function atEmail(world: World = open()): Promise<World> {
  await world.visitor.fillContact();
  return world;
}

/** A visitor past contact and email, on the first project question. */
export async function atQuestions(world: World = open()): Promise<World> {
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  return world;
}

/** A visitor with the eight fields captured and the message typed. */
export async function atMessage(world: World = open(), brief = BRIEF): Promise<World> {
  await world.visitor.captureAll(brief);
  return world;
}

/** A visitor with TU BRIEF on screen, about to confirm. */
export async function atReview(world: World = open(), brief = BRIEF): Promise<World> {
  await world.visitor.captureAll(brief);
  await world.visitor.review();
  return world;
}

/** Resolves once the current submission attempt is no longer pending. */
export const settled = (world: World, timeoutMs = 2000) =>
  waitForState(world.controller, (state) => state.mode !== 'submitting', timeoutMs);

/** Resolves once voice has closed with a recoverable error and the visitor is back in capture. */
export const recovered = (world: World) =>
  waitForState(world.controller, (state) => state.mode === 'capture' && state.voiceError !== null);

/** Whether every microphone track was stopped and every audio context closed. */
export const released = (world: World) =>
  world.audio.tracks.every((track) => track.stopped) && world.audio.contexts.every((context) => context.closed);

/** Each answer the frontend gave Gemini on the channel, as [call id, result]. */
export const results = (session: ScriptedSession) =>
  session.toolResponses.flatMap((reply) =>
    reply.functionResponses.map((answer) => [answer.id, answer.response.result]),
  );

export const leadCalls = (world: World) => world.network.calls.filter((call) => call.path === '/api/lead');

export const tokenCalls = (world: World) => world.network.calls.filter((call) => call.path === '/api/voice-token');

export const webhookPosts = (world: World) => world.outside.webhook.calls.filter((call) => call.method === 'POST');

/** The active project question's index, or the step when the visitor is not on a question. */
export const position = (world: World) => {
  const { step, questionIndex } = world.controller.getState();
  return step === 'question' ? questionIndex : step;
};

/** A promise that never settles: a party that never answers. */
export const never = <T>() => new Promise<T>(() => undefined);

/** Waits the given real time. */
export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The visitor's browser posting to one of the product's two endpoints, as any client can. */
export const post = (world: World, path: '/api/lead' | '/api/voice-token', body?: unknown) =>
  world.network.fetch(path, {
    method: 'POST',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });

/**
 * The whole product with a lead request altered in transit: its email made invalid, as a client that
 * skips the browser's validation would send it. The real frontend validates with the same catalog,
 * so only this way does the real lead-submitter answer a 4xx to the real frontend.
 */
export const openTampered = (faroMode: SinkMode = 'available') =>
  openWith(async (path, request, forward) => {
    if (path !== '/api/lead') return forward(path, request);
    const body = { ...((await request.json()) as Record<string, string>), email: 'ana@example' };
    return forward(
      path,
      new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }),
    );
  }, faroMode);

/**
 * The whole product with a lead-submitter that never answers the browser. With `processing`, the
 * request still reaches lead-submitter, which goes on and delivers it, but its answer is lost.
 */
export const openSilentLead = (options: { processing?: boolean; answered?: number } = {}) => {
  let seen = 0;
  return openWith((path, request, forward) => {
    if (path !== '/api/lead') return forward(path, request);
    seen += 1;
    if (seen <= (options.answered ?? 0)) return forward(path, request);
    if (options.processing) void forward(path, request);
    return never<Response>();
  });
};

/** The whole product with a token issuer that never answers the browser (voice stays starting). */
export const openSilentIssuer = () =>
  openWith((path, request, forward) => (path === '/api/voice-token' ? never<Response>() : forward(path, request)));

/**
 * The webhook answering each delivery with `answer` (e.g. a 2xx without a body, or a refused connection
 * when it throws) in place of the world's receipt; `at` is the receiver's address (the configured one by
 * default).
 */
export function webhookAnswers(world: World, answer: () => Response, at: string = WEBHOOK_URL): void {
  const inner = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== at) return inner(input, init);
    world.outside.webhook.calls.push({ url, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
    return answer();
  });
}

/** Keeps what `take` returns at the first journey state that satisfies `predicate`. */
export function snapshotOn<T>(world: World, predicate: (state: JourneyState) => boolean, take: () => T) {
  let seen: { value: T } | undefined;
  world.controller.subscribe(() => {
    if (seen === undefined && predicate(world.controller.getState())) seen = { value: take() };
  });
  return () => seen?.value;
}

/**
 * Holds Gemini Live's setupComplete of every session opened from now on, as a server still
 * configuring the session would; `release()` sends the held ones.
 */
export function holdSetup(world: World) {
  const held: (() => void)[] = [];
  const createClient = world.live.createClient.bind(world.live);
  world.live.createClient = (options) => {
    const client = createClient(options);
    const connect = client.live.connect.bind(client.live);
    client.live.connect = async (params) => {
      const session = (await connect(params)) as ScriptedSession;
      const receive = session.receive.bind(session);
      (session as { receive: (message: unknown) => void }).receive = (message) => {
        const setup = typeof message === 'object' && message !== null && 'setupComplete' in message;
        if (setup) held.push(() => receive(message));
        else receive(message);
      };
      return session;
    };
    return client;
  };
  return { release: () => held.splice(0).forEach((send) => send()) };
}

/**
 * Lets `ms` of time pass on fake timers: every setTimeout, setInterval and clock of the page and the
 * functions runs as if that time had passed. AbortSignal.timeout (the lead client's 9.5 s bound, the
 * webhook client's 8 s) runs on Node's own timers, which fake timers do not reach.
 */
export async function fastForward(ms: number): Promise<void> {
  vi.useFakeTimers();
  try {
    await vi.advanceTimersByTimeAsync(ms);
  } finally {
    vi.useRealTimers();
  }
}

/** One host element of the page, as the product's components render it now, with its handlers. */
export interface PageNode {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly (PageNode | string)[];
}

/** Every element of the tree that satisfies `predicate`, in document order. */
export const findAll = (nodes: readonly (PageNode | string)[], predicate: (node: PageNode) => boolean): PageNode[] =>
  nodes.flatMap((node) =>
    typeof node === 'string' ? [] : [...(predicate(node) ? [node] : []), ...findAll(node.children, predicate)],
  );

/** The text an element shows. */
export const textOf = (node: PageNode | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');

type Dispatcher = Record<string, (...args: never[]) => unknown>;

/** What the page's effects reach of the browser when they run (openSite); without it, no effect runs. */
export interface PageEffects {
  /** The browser object a host element's ref holds, or null to leave the ref empty. */
  host(type: string, props: Readonly<Record<string, unknown>>): unknown;
  /** Runs the effects' work with the browser's document in place. */
  run(work: () => void): void;
}

/** One useEffect or useLayoutEffect of a component: its last dependencies and its cleanup. */
class EffectSlot {
  deps: readonly unknown[] | undefined = undefined;
  cleanup: (() => void) | undefined = undefined;
  mounted = false;
}

const sameDeps = (before: readonly unknown[] | undefined, after: readonly unknown[] | undefined) =>
  before !== undefined &&
  after !== undefined &&
  before.length === after.length &&
  before.every((value, index) => Object.is(value, after[index]));

const DISPATCHER = (
  React as unknown as {
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: { ReactCurrentDispatcher: { current: unknown } };
  }
).__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher;

const FORWARD_REF = Symbol.for('react.forward_ref');
const MEMO = Symbol.for('react.memo');

/**
 * The page as the visitor's browser holds it between events: the product's own component tree
 * (CaptureApp over the world's controller, as src/main.tsx mounts it), evaluated with a minimal hooks
 * dispatcher in place of react-dom, which needs a DOM the stack has not. Each component keeps its
 * state while its type and key stay at the same place, and loses it when they change, as React does;
 * effects do not run. `render()` gives the host elements with their real handlers, so a test acts on
 * the page by calling them (`onClick`, `onKeyDown`) and renders again.
 *
 * `root` replaces the evaluated tree (openSite gives LandingPage, as src/main.tsx mounts it). With
 * `effects`, the components' effects run after each render, as React runs them after a commit — only
 * when their dependencies changed, the previous cleanup first, every cleanup on unmount — and a host
 * element's ref holds the browser object `effects.host` gives for it.
 */
export function livePage(
  world: Pick<World, 'controller'>,
  options: { root?: () => ReactElement; effects?: PageEffects } = {},
) {
  const states = new Map<string, { value: unknown }[]>();
  let rendered = new Set<string>();
  let ids = 0;
  const pending: (() => void)[] = [];
  const { effects } = options;
  const root = options.root ?? (() => createElement(CaptureApp, { controller: world.controller }));

  /** The effect hook: queued to run after the render when its dependencies changed. */
  function effect(slot: (initial: () => unknown) => { value: unknown }, create: () => unknown, deps?: unknown[]) {
    const record = slot(() => new EffectSlot()).value as EffectSlot;
    if (effects === undefined || (record.mounted && sameDeps(record.deps, deps))) return;
    record.mounted = true;
    record.deps = deps;
    pending.push(() => {
      record.cleanup?.();
      const made = create();
      record.cleanup = typeof made === 'function' ? (made as () => void) : undefined;
    });
  }

  function call(path: string, component: (props: unknown) => unknown, props: unknown): unknown {
    rendered.add(path);
    const slots = states.get(path) ?? [];
    states.set(path, slots);
    let index = 0;
    const slot = (initial: () => unknown) => {
      const at = index++;
      slots[at] ??= { value: initial() };
      return slots[at];
    };
    const setter = (held: { value: unknown }) => (next: unknown) => {
      held.value = typeof next === 'function' ? (next as (value: unknown) => unknown)(held.value) : next;
    };
    const dispatcher: Dispatcher = {
      useState: ((initial: unknown) => {
        const held = slot(() => (typeof initial === 'function' ? (initial as () => unknown)() : initial));
        return [held.value, setter(held)];
      }) as never,
      useReducer: ((
        reducer: (state: unknown, action: unknown) => unknown,
        arg: unknown,
        init?: (arg: unknown) => unknown,
      ) => {
        const held = slot(() => (init ? init(arg) : arg));
        return [held.value, (action: unknown) => void (held.value = reducer(held.value, action))];
      }) as never,
      useRef: ((initial: unknown) => slot(() => ({ current: initial })).value) as never,
      useEffect: ((create: () => unknown, deps?: unknown[]) => effect(slot, create, deps)) as never,
      useLayoutEffect: ((create: () => unknown, deps?: unknown[]) => effect(slot, create, deps)) as never,
      useInsertionEffect: (() => void slot(() => null)) as never,
      useImperativeHandle: (() => void slot(() => null)) as never,
      useCallback: ((callback: unknown) => callback) as never,
      useMemo: ((make: () => unknown) => make()) as never,
      useContext: ((context: { _currentValue: unknown }) => context._currentValue) as never,
      useId: (() => slot(() => `:page${(ids += 1)}:`).value) as never,
      useSyncExternalStore: ((_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot()) as never,
      useDebugValue: (() => undefined) as never,
      useTransition: (() => [false, (work: () => void) => work()]) as never,
      useDeferredValue: ((value: unknown) => value) as never,
    };
    const previous = DISPATCHER.current;
    DISPATCHER.current = dispatcher;
    try {
      return component(props);
    } finally {
      DISPATCHER.current = previous;
    }
  }

  function evaluate(node: unknown, path: string): (PageNode | string)[] {
    if (node === null || node === undefined || typeof node === 'boolean') return [];
    if (typeof node === 'string' || typeof node === 'number') return [String(node)];
    if (Array.isArray(node)) return node.flatMap((child, index) => evaluate(child, `${path}[${index}]`));
    const element = node as ReactElement & { ref?: unknown };
    const type = element.type as unknown;
    const props = element.props as Record<string, unknown>;
    const here = `${path}/${element.key ?? ''}`;
    if (typeof type === 'string') {
      const ref = element.ref as { current: unknown } | ((value: unknown) => void) | null | undefined;
      const host = effects === undefined || ref == null ? null : effects.host(type, props);
      if (host !== null && typeof ref === 'function') ref(host);
      else if (host !== null && ref != null && typeof ref === 'object') ref.current = host;
      return [{ type, props, children: evaluate(props.children, `${here}${type}`) }];
    }
    if (type === Fragment) return evaluate(props.children, here);
    if (typeof type === 'function') {
      if ((type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent) {
        throw new Error(`livePage: class component ${type.name} is not supported`);
      }
      const at = `${here}${type.name}`;
      return evaluate(call(at, type as (props: unknown) => unknown, props), at);
    }
    const special = type as { $$typeof?: symbol; render?: (props: unknown, ref: unknown) => unknown; type?: unknown };
    if (special.$$typeof === FORWARD_REF && special.render) {
      const render = special.render;
      const at = `${here}forwardRef`;
      return evaluate(
        call(at, (inner) => render(inner, element.ref ?? null), props),
        at,
      );
    }
    if (special.$$typeof === MEMO) return evaluate({ ...element, type: special.type }, path);
    throw new Error('livePage: unsupported element type');
  }

  return {
    /** The page now: the host elements the product's components render, with their handlers. */
    render(): (PageNode | string)[] {
      rendered = new Set();
      const tree = evaluate(root(), '');
      const unmounted: EffectSlot[] = [];
      for (const path of [...states.keys()]) {
        if (rendered.has(path)) continue;
        unmounted.push(
          ...(states.get(path) ?? []).flatMap(({ value }) => (value instanceof EffectSlot ? [value] : [])),
        );
        states.delete(path);
      }
      if (effects !== undefined) {
        const work = [...unmounted.map((record) => () => record.cleanup?.()), ...pending.splice(0)];
        if (work.length > 0) effects.run(() => work.forEach((run) => run()));
      }
      return tree;
    },
  };
}

/** The approved catalogs of the project questions, in the order REQ-0052 lists them. */
export const CATALOGS = {
  projectType: ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other'],
  budget: ['lt10k', '10to20k', '20to30k', 'quote'],
  timeline: ['urgent', '1to3', '3to6', 'flexible'],
  industry: ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other'],
} as const;

/**
 * The visitor operating the active question's selector with keys and clicks. With no DOM in the
 * stack, the inputs go through the selector's own published rule (nextSelectView, what GlassSelect
 * applies on each key and click) over the question's catalog; an option chosen reaches the journey
 * as GlassSelect's onChoose does. Returns the selector's last view.
 */
export async function operateSelector(
  world: World,
  field: keyof typeof CATALOGS,
  inputs: readonly SelectInput[],
  view: SelectView = { open: false, highlighted: 0 },
): Promise<SelectView> {
  const options = CATALOGS[field];
  let current = view;
  for (const input of inputs) {
    const step = nextSelectView(current, input, options.length);
    current = step.view;
    const code = step.chosen === null ? undefined : options[step.chosen];
    if (code !== undefined) await world.visitor.choose(field, code);
  }
  return current;
}

// ---------------------------------------------------------------------------------------------
// The presentation (change request #44): the whole page as src/main.tsx mounts it, and the browser
// around it — the window's scroll, keys, pointer and touch, the document, the <video>, the
// reduced-motion query and the IntersectionObserver.
// ---------------------------------------------------------------------------------------------

/** Where each part of the page lies, in px from the top of the document. */
export type Layout = Record<SectionId | 'footer', { top: number; height: number }>;

/** The parts of the page in their order, each one right after the previous (heights in px). */
export function stack(heights: Readonly<Record<SectionId | 'footer', number>>): Layout {
  let top = 0;
  const parts = ['inicio', 'captura', 'ventajas', 'preguntas', 'footer'] as const;
  return Object.fromEntries(
    parts.map((part) => {
      const rect = { top, height: heights[part] };
      top += heights[part];
      return [part, rect];
    }),
  ) as Layout;
}

/** A page whose inquiry, advantages and questions each fit in the 1000 px window (test data). */
export const FITTING: Layout = stack({ inicio: 3800, captura: 900, ventajas: 900, preguntas: 900, footer: 400 });

/** One frame of the browser: every 16 ms. */
const FRAME_MS = 16;

/** Assumption: as browsers do, PageDown and Space move 87.5 % of the window, an arrow key 40 px. */
const PAGE_KEY_SHARE = 0.875;
const ARROW_KEY_PX = 40;

/** The browser's window, document and IntersectionObserver around one page load. */
export interface SiteWindow {
  /** The narrow port page-scroller has over them, as src/main.tsx builds it over the real ones. */
  readonly port: ScrollPort;
  readonly layout: Layout;
  /** Every scroll the page itself asked for (scrollTo), in order; the visitor's own are not in it. */
  readonly moves: { top: number; behavior: 'smooth' | 'instant' }[];
  /** Every section the page moved the focus to. */
  readonly focused: SectionId[];
  /** Every address opened in another tab. */
  readonly tabs: string[];
  /** Every address the site's tab left for. */
  readonly left: string[];
  /** The browser object a ref of the advantages' root holds (watched by the IntersectionObserver). */
  readonly advantagesRoot: object;
  readonly IntersectionObserver: unknown;
  y(): number;
  height(): number;
  overflow(): string;
  restoration(): string | undefined;
  hash(): string;
  /** Px of a part inside the window now. */
  share(part: SectionId | 'footer'): number;
  /** One wheel event; true when the page prevented it, else the browser scrolled the page by it. */
  wheel(deltaY: number): boolean;
  /** A finger moving `distance` px up the screen (down the page) in 10 px steps; true when any step was prevented. */
  swipe(distance: number): boolean;
  /** One key press on the page; the browser scrolls for a scrolling key nobody prevented. */
  key(key: string): boolean;
  /** The visitor dragging the scrollbar to `top`. */
  drag(top: number): void;
  /** A press (click) landing inside or outside #captura. */
  click(insideInquiry: boolean): void;
  /** The focus inside #captura or outside it. */
  focusInquiry(inside: boolean): void;
  /** The address' fragment changed (hashchange). */
  navigate(hash: string): void;
  /** A part changes its height (the later parts move with it); the browser fires a scroll event. */
  resize(part: SectionId | 'footer', height: number): void;
  /** The window changes its height; the browser fires a scroll event. */
  setHeight(height: number): void;
  /** `ms` of time pass: the browser's frames and every timer of the page run. */
  wait(ms: number): Promise<void>;
  /** Runs `work` with the browser's document in place. */
  withDocument(work: () => void): void;
}

export function createSiteWindow(options: { hash?: string; height?: number; layout?: Layout } = {}): SiteWindow {
  const layout: Layout = { ...(options.layout ?? LAYOUT) };
  let height = options.height ?? 1000;
  let y = 0;
  let overflow = '';
  let hash = options.hash ?? '';
  let inquiryFocus = false;
  let restoration: string | undefined;
  const wheel = new Set<(event: WheelEventLike) => void>();
  const touch = new Set<(event: TouchEventLike) => void>();
  const scroll = new Set<() => void>();
  const click = new Set<(event: { insideInquiry: boolean }) => void>();
  const hashChange = new Set<(hash: string) => void>();
  const documentListeners = new Map<string, Set<(event: unknown) => void>>();
  const advantagesRoot = {};
  const observers = new Set<{ callback: (entries: unknown[]) => void; thresholds: number[]; reached: number }>();

  const add = <T>(set: Set<T>, handler: T) => {
    set.add(handler);
    return () => void set.delete(handler);
  };
  const end = () => Math.max(0, layout.footer.top + layout.footer.height - height);
  const share = (part: SectionId | 'footer') => {
    const rect = layout[part];
    return Math.max(0, Math.min(rect.top + rect.height, y + height) - Math.max(rect.top, y));
  };

  /** The IntersectionObserver calls back when the share of #ventajas in view crosses one of its thresholds. */
  function observe(observer: { callback: (entries: unknown[]) => void; thresholds: number[]; reached: number }) {
    const ratio = Math.min(1, share('ventajas') / layout.ventajas.height);
    const reached = observer.thresholds.filter((threshold) => ratio >= threshold).length;
    if (reached === observer.reached) return;
    observer.reached = reached;
    observer.callback([{ intersectionRatio: ratio, isIntersecting: ratio > 0 }]);
  }

  function setY(top: number) {
    y = Math.min(Math.max(top, 0), end());
    scroll.forEach((handler) => handler());
    observers.forEach(observe);
  }

  const document = {
    activeElement: null as unknown,
    body: {},
    documentElement: {},
    visibilityState: 'visible',
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      const listeners = documentListeners.get(type) ?? new Set();
      documentListeners.set(type, listeners.add(listener));
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) =>
      void documentListeners.get(type)?.delete(listener),
  };

  function withDocument(work: () => void): void {
    const global = globalThis as { document?: unknown };
    const previous = global.document;
    global.document = document;
    try {
      work();
    } finally {
      if (previous === undefined) delete global.document;
      else global.document = previous;
    }
  }

  class SiteIntersectionObserver {
    private readonly entry: { callback: (entries: unknown[]) => void; thresholds: number[]; reached: number };
    constructor(callback: (entries: unknown[]) => void, init: { threshold?: number | number[] } = {}) {
      const thresholds = init.threshold === undefined ? [0] : [init.threshold].flat();
      this.entry = { callback, thresholds, reached: -1 };
    }
    observe(target: unknown) {
      if (target !== advantagesRoot) return; // only the advantages' root is a part of the scripted layout
      observers.add(this.entry);
      queueMicrotask(() => observers.has(this.entry) && observe(this.entry));
    }
    unobserve() {
      observers.delete(this.entry);
    }
    disconnect() {
      observers.delete(this.entry);
    }
    takeRecords() {
      return [];
    }
  }

  const scrolling = (key: string): number | null => {
    if (key === 'PageDown' || key === ' ') return y + height * PAGE_KEY_SHARE;
    if (key === 'PageUp') return y - height * PAGE_KEY_SHARE;
    if (key === 'ArrowDown') return y + ARROW_KEY_PX;
    if (key === 'ArrowUp') return y - ARROW_KEY_PX;
    if (key === 'End') return end();
    if (key === 'Home') return 0;
    return null;
  };

  const site: SiteWindow = {
    port: {
      scrollY: () => y,
      windowHeight: () => height,
      rect: (id) => layout[id],
      scrollTo: (top, behavior) => {
        site.moves.push({ top, behavior });
        setY(top); // a smooth scroll is taken as done at once
      },
      onWheel: (handler) => add(wheel, handler),
      onTouch: (handler) => add(touch, handler),
      onScroll: (handler) => add(scroll, handler),
      onClick: (handler) => add(click, handler),
      onHashChange: (handler) => add(hashChange, handler),
      hash: () => hash,
      setRootOverflow: (value) => void (overflow = value),
      setScrollRestoration: (value) => void (restoration = value),
      activeElementInInquiry: () => inquiryFocus,
      focusSection: (id) => {
        site.focused.push(id);
        inquiryFocus = id === 'captura'; // the focused section itself is then the active element
      },
      now: () => performance.now(),
      requestFrame: (callback) => setTimeout(() => callback(performance.now()), FRAME_MS) as unknown as number,
      cancelFrame: (handle) => clearTimeout(handle as unknown as ReturnType<typeof setTimeout>),
    },
    layout,
    moves: [],
    focused: [],
    tabs: [],
    left: [],
    advantagesRoot,
    IntersectionObserver: SiteIntersectionObserver,
    y: () => y,
    height: () => height,
    overflow: () => overflow,
    restoration: () => restoration,
    hash: () => hash,
    share,
    wheel(deltaY) {
      let prevented = false;
      const event = { deltaY, preventDefault: () => void (prevented = true) };
      wheel.forEach((handler) => handler(event));
      if (!prevented && overflow !== 'hidden') setY(y + deltaY);
      return prevented;
    },
    swipe(distance) {
      let any = false;
      let finger = 500;
      const send = (phase: TouchEventLike['phase'], at: number) => {
        let prevented = false;
        touch.forEach((handler) => handler({ phase, y: at, preventDefault: () => void (prevented = true) }));
        return prevented;
      };
      send('start', finger);
      const steps = Math.max(1, Math.round(Math.abs(distance) / 10));
      for (let step = 0; step < steps; step += 1) {
        const next = finger - distance / steps;
        const prevented = send('move', next);
        any ||= prevented;
        if (!prevented && overflow !== 'hidden') setY(y + (finger - next));
        finger = next;
      }
      send('end', finger);
      return any;
    },
    key(key) {
      let prevented = false;
      const event = { key, shiftKey: false, preventDefault: () => void (prevented = true) };
      withDocument(() => documentListeners.get('keydown')?.forEach((listener) => listener(event)));
      const target = scrolling(key);
      if (!prevented && target !== null && overflow !== 'hidden') setY(target);
      return prevented;
    },
    drag(top) {
      if (overflow !== 'hidden') setY(top); // a locked page shows no scrollbar
    },
    click(insideInquiry) {
      click.forEach((handler) => handler({ insideInquiry }));
    },
    focusInquiry(inside) {
      inquiryFocus = inside;
    },
    navigate(next) {
      hash = next;
      hashChange.forEach((handler) => handler(next));
    },
    resize(part, next) {
      const delta = next - layout[part].height;
      const parts = ['inicio', 'captura', 'ventajas', 'preguntas', 'footer'] as const;
      parts.forEach((each) => {
        const rect = layout[each];
        if (each === part) layout[each] = { top: rect.top, height: next };
        else if (rect.top > layout[part].top) layout[each] = { top: rect.top + delta, height: rect.height };
      });
      setY(y);
    },
    setHeight(next) {
      height = next;
      setY(y);
    },
    async wait(ms) {
      await vi.advanceTimersByTimeAsync(ms);
    },
    withDocument,
  };
  return site;
}

export interface SiteOptions {
  faroMode?: SinkMode;
  reducedMotion?: boolean;
  video?: VideoScript;
  /** The address' fragment the page is opened with. */
  hash?: string;
  /** The window's height, in px (1000 by default). */
  height?: number;
  layout?: Layout;
  /** The browser's network in the test's hands, as openWith gives it. */
  serve?: (
    path: string,
    request: Request,
    forward: (path: string, request: Request) => Promise<Response>,
  ) => Promise<Response>;
}

/** One page load of the whole site: the whole product, with the presentation around the inquiry. */
export interface Site extends World {
  readonly landing: LandingPageController;
  readonly video: ScriptedVideo;
  readonly window: SiteWindow;
  readonly motion: ScriptedMotion;
  /** The page now, as React has it after the last change: the host elements with their handlers. */
  render(): (PageNode | string)[];
  /** The whole page's markup, as react-dom/server renders it now. */
  html(): string;
  /** The visitor presses an element of the page; a link nobody prevented is followed by the browser. */
  press(node: PageNode): { prevented: boolean };
  /** The browser gives the video's result for its script; a refused play() is reported once it settles. */
  videoResult(): Promise<void>;
}

/** Whether `node` is inside section #captura of the page `tree`. */
function inInquiry(tree: readonly (PageNode | string)[], node: PageNode): boolean {
  const [inquiry] = findAll(tree, (each) => each.type === 'section' && each.props.id === 'captura');
  return inquiry !== undefined && (inquiry === node || findAll(inquiry.children, (each) => each === node).length > 0);
}

/**
 * A fresh page load of the whole site, wired as src/main.tsx wires it — one flow telemetry shared by
 * capture-app and landing-page, landing-page with the capture controller, the page scroller over the
 * scripted window, the scripted reduced-motion query and the clock — and mounted as React mounts
 * LandingPage: the page's own component tree (livePage) with its effects, so BackgroundVideo drives the
 * scripted <video>, SiteNavigation listens to the document's keys and AdvantagesSection is watched by the
 * scripted IntersectionObserver. The browser's network reaches both functions in process. Time is the
 * page's fake clock: `window.wait(ms)` lets it pass.
 */
export function openSite(options: SiteOptions = {}): Site {
  if (!vi.isFakeTimers()) {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
      shouldAdvanceTime: true,
    });
  }
  const outside = installOutside();
  const forward = serveBackends(started());
  const { serve } = options;
  const trace: string[] = [];
  const network = createBrowserNetwork(
    (path, request) => (serve === undefined ? forward(path, request) : serve(path, request, forward)),
    trace,
  );
  const faro = createFaroSink();
  faro.mode = options.faroMode ?? 'available';
  const live = createScriptedGeminiLive(trace);
  const audio = createScriptedAudio(trace);
  const telemetry = createTelemetry(faro);
  const controller = createFrontend({ network, faro, live, audio, telemetry });
  const window = createSiteWindow(options);
  const motion = createScriptedMotion(options.reducedMotion ?? false);
  const video = createScriptedVideo(options.video ?? 'plays');
  const landing = createLandingPage({
    capture: controller,
    telemetry,
    scroller: createPageScroller({ port: window.port }),
    matchMedia: (query) => motion.matchMedia(query),
    now: () => Date.now(),
  });
  vi.stubGlobal('IntersectionObserver', window.IntersectionObserver);
  const view = livePage(
    { controller },
    {
      root: () => createElement(LandingPage, { controller: landing }),
      effects: {
        host: (type, props) => (type === 'video' ? video : 'data-entered' in props ? window.advantagesRoot : null),
        run: (work) => window.withDocument(work),
      },
    },
  );
  let tree = view.render();
  let rendering = false;
  const render = () => {
    if (rendering) return tree;
    rendering = true;
    try {
      tree = view.render();
    } finally {
      rendering = false;
    }
    return tree;
  };
  landing.subscribe(() => void render()); // React renders the page again after each change of the view

  const site: Site = {
    trace,
    network,
    faro,
    live,
    audio,
    controller,
    outside,
    visitor: scriptedVisitor(controller),
    page: () => page(controller),
    async startVoice() {
      await site.visitor.pressMic();
      await waitForState(controller, (state) => state.mode === 'voice-active');
      return live.last();
    },
    landing,
    video,
    window,
    motion,
    render,
    html: () => renderToStaticMarkup(createElement(LandingPage, { controller: landing })),
    press(node) {
      let prevented = false;
      const inside = inInquiry(tree, node);
      if (['a', 'button', 'input', 'textarea', 'select'].includes(node.type)) window.focusInquiry(inside);
      const handler = node.props.onClick as ((event: unknown) => void) | undefined;
      handler?.({
        preventDefault: () => void (prevented = true),
        currentTarget: { focus: () => undefined },
        target: {},
      });
      window.click(inside);
      if (!prevented && node.type === 'a') {
        const href = String(node.props.href ?? '');
        if (node.props.target === '_blank') window.tabs.push(href);
        else if (href.startsWith('#')) window.navigate(href);
        else window.left.push(href);
      }
      render();
      return { prevented };
    },
    async videoResult() {
      video.result();
      await settle();
      render();
    },
  };
  return site;
}

/** The part of the page with the given id (a section), or the footer. */
export function partOf(tree: readonly (PageNode | string)[], part: SectionId | 'footer'): PageNode {
  const [node] = findAll(tree, (each) =>
    part === 'footer' ? each.type === 'footer' : each.type === 'section' && each.props.id === part,
  );
  if (node === undefined) throw new Error(`the page has no ${part}`);
  return node;
}

/** The elements whose whole text is `text`. */
export const withText = (tree: readonly (PageNode | string)[], text: string) =>
  findAll(tree, (node) => textOf(node).trim() === text);

/** The class names of an element. */
export const classesOf = (node: PageNode): string[] =>
  String(node.props.className ?? '')
    .split(/\s+/)
    .filter(Boolean);

/**
 * Whether an element is displayed in a window `width` px wide, from its Tailwind classes as Tailwind 3
 * defines them (tailwind.config.js keeps the default screens: lg is 1024 px): `hidden` hides it,
 * `lg:hidden` hides it from 1024 px, an `lg:` display class shows it from 1024 px.
 */
export function displayedAt(node: PageNode, width: number): boolean {
  const classes = classesOf(node);
  let shown = !classes.includes('hidden');
  if (width >= 1024) {
    if (classes.includes('lg:hidden')) shown = false;
    else if (classes.some((name) => /^lg:(block|inline-block|inline|flex|inline-flex|grid)$/.test(name))) shown = true;
  }
  return shown;
}

/** The page as a window `width` px wide displays it: every element not displayed is left out. */
export function displayed(tree: readonly (PageNode | string)[], width: number): (PageNode | string)[] {
  return tree.flatMap((node): (PageNode | string)[] => {
    if (typeof node === 'string') return [node];
    return displayedAt(node, width) ? [{ ...node, children: displayed(node.children, width) }] : [];
  });
}

/** The narrative panels: each one's index, whether it is shown and its opacity. */
export const panelsOf = (tree: readonly (PageNode | string)[]) =>
  findAll(tree, (node) => node.props['data-panel'] !== undefined).map((node) => ({
    node,
    index: Number(node.props['data-panel']),
    visible: node.props['data-visible'] === true,
    opacity: Number((node.props.style as { opacity?: number } | undefined)?.opacity ?? 1),
  }));

/** The look of the video and the mist over it, as the page renders them now. */
export function lookOf(tree: readonly (PageNode | string)[]) {
  const [video] = findAll(tree, (node) => node.type === 'video');
  const [mist] = findAll(tree, (node) => node.props['data-mist'] !== undefined);
  const filter = String((video?.props.style as { filter?: string } | undefined)?.filter ?? '');
  const transform = String((video?.props.style as { transform?: string } | undefined)?.transform ?? '');
  return {
    blurPx: Number(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? NaN),
    zoom: Number(/scale\(([\d.]+)\)/.exec(transform)?.[1] ?? NaN),
    mist: Number((mist?.props.style as { opacity?: number } | undefined)?.opacity ?? NaN),
  };
}

/** The links and buttons whose text, or accessible name, is `name`. */
export const controlsNamed = (tree: readonly (PageNode | string)[], name: string) =>
  findAll(
    tree,
    (node) =>
      (node.type === 'a' || node.type === 'button') &&
      (textOf(node).trim() === name || node.props['aria-label'] === name),
  );

/** The navbar. */
export const navOf = (tree: readonly (PageNode | string)[]) => {
  const [nav] = findAll(tree, (node) => node.type === 'nav' && node.props['aria-label'] === 'Principal');
  if (nav === undefined) throw new Error('the page has no navbar');
  return nav;
};

/** The full-screen menu, when it is open. */
export const menuOf = (tree: readonly (PageNode | string)[]) =>
  findAll(tree, (node) => node.props.role === 'dialog' && node.props['aria-label'] === 'Menú')[0];

/** The lowest scroll position: the footer's end at the bottom of the window. */
export const bottomOf = (window: SiteWindow) =>
  Math.max(0, window.layout.footer.top + window.layout.footer.height - window.height());

/** The visitor presses the control named `name` inside `scope` (a function of the page now). */
export function pressNamed(site: Site, scope: (tree: (PageNode | string)[]) => PageNode | undefined, name: string) {
  const where = scope(site.render());
  const [control] = where === undefined ? [] : controlsNamed([where], name);
  if (control === undefined) throw new Error(`no control named ${name}`);
  return site.press(control);
}

/**
 * The visitor goes through the whole presentation: the panels by wheel gestures, the page by keys down
 * to the footer, every link of the navbar, the menu and the footer, the menu closed by Cerrar and by
 * Escape, every question of the FAQ, and the arrow of a panel — stopping after each step.
 */
export async function tour(site: Site): Promise<void> {
  const { window } = site;
  const stop = () => window.wait(200);
  for (const delta of [120, 120, -120, 120]) {
    window.wheel(delta);
    await window.wait(1300);
  }
  for (let presses = 0; presses < 30 && window.y() < bottomOf(window); presses += 1) {
    window.key('PageDown');
    await stop();
  }
  const sections = ['INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS'];
  for (const name of ['TBO STUDIO', ...sections]) {
    pressNamed(site, navOf, name);
    await stop();
  }
  for (const name of sections) {
    pressNamed(site, (tree) => partOf(tree, 'footer'), name);
    await stop();
  }
  for (const name of sections) {
    pressNamed(site, navOf, 'MENU');
    pressNamed(site, menuOf, name);
    await stop();
  }
  pressNamed(site, navOf, 'MENU');
  pressNamed(site, menuOf, 'Cerrar');
  pressNamed(site, navOf, 'MENU');
  window.key('Escape');
  for (let index = 0; index < 6; index += 1) {
    const question = findAll([partOf(site.render(), 'preguntas')], (node) => node.type === 'button')[index];
    if (question !== undefined) site.press(question);
  }
  window.drag(restPoints(window)[1] ?? 0);
  await stop();
  const shown = panelsOf(site.render()).find((panel) => panel.visible);
  const [arrow] = shown === undefined ? [] : findAll([shown.node], (node) => node.type === 'a');
  if (arrow !== undefined) site.press(arrow);
  await stop();
}

/** The rest points of the panel track (D18): where panel 1, 2 and 3 are shown, in px of scroll. */
export const restPoints = (window: SiteWindow) => {
  const range = window.layout.inicio.height - window.height();
  return [0, 0.475 * range, range].map((point) => window.layout.inicio.top + point);
};

// ---------------------------------------------------------------------------------------------
// The security suite: decoy data and the count of leaks.
// ---------------------------------------------------------------------------------------------

/** Decoy values the visitor gives (test data): each long enough to be found inside any text. */
export const CANARY_BRIEF = {
  name: 'Canario Nombre Qx7Zr',
  phone: '+52 55 7310 4486',
  company: 'Canario Empresa Qx7Zr',
  email: 'canario.qx7zr@example.com',
  projectType: 'ecommerce',
  budget: '20to30k',
  timeline: 'urgent',
  industry: 'education',
  message: 'Canario mensaje confidencial Qx7Zr',
} as const;

/** Decoy credentials the functions are configured with (test data). */
export const CANARY_SETTINGS = {
  GEMINI_API_KEY: 'canary-gemini-key-Qx7Zr-not-real',
  LEAD_WEBHOOK_SECRET: 'canary-webhook-secret-Qx7Zr-not-real',
  LOKI_TOKEN: 'canary-loki-token-Qx7Zr-not-real',
} as const;

/**
 * The protected values a telemetry item must never carry: the decoy brief (the catalog codes too),
 * the world's brief (its email is in the page address the Faro SDK attaches as metadata), the decoy
 * credentials, the credentials the token source issued and the audio that crossed the channel both
 * ways (the visitor's chunks and the assistant's).
 */
export function protectedValues(world: World, sessions: readonly ScriptedSession[] = world.live.sessions): string[] {
  const audio = sessions.flatMap((session) => session.audio.map((chunk) => JSON.stringify(chunk)));
  const values = [
    ...Object.values(CANARY_BRIEF),
    BRIEF.email,
    ...Object.values(CANARY_SETTINGS),
    ...world.outside.gemini.issued,
    ASSISTANT_AUDIO,
    ...audio.flatMap((chunk) => chunk.match(/[A-Za-z0-9+/=]{24,}/g) ?? []),
  ];
  // A value written into an address is still the value: its URL-encoded form counts as well.
  return [...new Set(values.flatMap((value) => [value, encodeURIComponent(value)]))];
}

/** Every string value and key of a telemetry item, however deep. */
function leaves(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(leaves);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, inner]) => [key, ...leaves(inner)]);
  }
  return [];
}

/**
 * Leaks: one per (telemetry item, protected value) pair where the item carries the value — inside any
 * string of it for a value of 8 characters or more, as a whole string for a shorter one (a catalog
 * code), so a short code is not found by chance inside a technical word.
 */
export function countLeaks(items: readonly unknown[], values: readonly string[]): number {
  const unique = [...new Set(values.filter((value) => value !== ''))];
  return items.reduce<number>((total, item) => {
    const strings = leaves(item);
    const found = unique.filter((value) =>
      value.length >= 8 ? strings.some((text) => text.includes(value)) : strings.includes(value),
    );
    return total + found.length;
  }, 0);
}

/** The Faro items of one flow that reached the collector, each event with the metadata it carried. */
export const faroItems = (world: World, flow: string) =>
  world.faro.events
    .map((event, index) => ({ event, meta: world.faro.metas[index] }))
    .filter((item) => item.event.event.startsWith(`tbo.${flow}.`));

/** The function's log lines of one flow, as Loki received them and as written to standard output. */
export const logItems = (world: World, flow: string) =>
  [...world.outside.lokiLines(), ...world.outside.stdout].filter((line) => line.event.startsWith(`tbo.${flow}.`));

const SECURITY_MEASUREMENTS = resolve('reports/security/measurements');

/**
 * Writes the leaks counted so far for one requirement (measurements.v1, unit `filtraciones` as its
 * threshold writes it) to its own file in the security suite's measurements folder.
 */
export function recordLeaks(requirement: string, value: number): void {
  const path = resolve(SECURITY_MEASUREMENTS, `${requirement}.json`);
  mkdirSync(dirname(path), { recursive: true });
  const measurements = [{ requirement, value, unit: 'filtraciones' }];
  writeFileSync(path, `${JSON.stringify({ contract: 'measurements.v1', measurements }, null, 2)}\n`);
}
