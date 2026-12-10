// @unit[background-video]
// Unit tests of background-video (docs/design/frontend.md, "Page and presentation" and ADR-0020), written
// before the code. Requirements: REQ-0216 (muted, in a loop, at 0.34, behind the whole page), REQ-0217 and
// REQ-0209 (a video that fails or is blocked leaves the page whole), REQ-0228 and REQ-0230 (reduced motion
// pauses it, a change plays or pauses it at once), REQ-0231 (the dark vignette), REQ-0211 (only the site's own
// resource), REQ-0260 (the first outcome is reported, once), REQ-0245 (it calls no service). Inputs: playback
// rate 0.34..0.34; video file size 0..3.6 MB. Interface capture crosses the trust boundary (input-validation).
//
// Assumptions: the behaviour lives in `createVideoDriver({video, onOutcome})`, which takes what it needs of an
// HTMLVideoElement (defaultPlaybackRate, playbackRate, play, pause, addEventListener, removeEventListener for
// `playing` and `error`) with `start(still)`, `setStill(still)` and `dispose()`; the component renders the <video>
// and the vignette from `{still, look, onOutcome}` and hands its element to the driver in an effect, which the
// stack's Node environment does not run, so it is read through its markup. The video file size is a budget on a
// static file of the site, which no unit test of this component can read: it is left to the software suite. The
// video's `src` is a path of the site itself (starts with "/"), the look is its `filter` (blur, brightness,
// saturate) and `transform` (scale), and the vignette is an element whose style holds the radial gradient. A
// `play()` that rejects with anything but NotAllowedError or AbortError is not specified and is not tested.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackgroundVideo, createVideoDriver, type VideoElementLike, type VideoOutcome } from './background-video';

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
// ---- end of the tree probe ----

afterEach(() => {
  vi.useRealTimers();
});

const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function fakeVideo(play: () => Promise<void> = () => Promise.resolve()) {
  const listeners: Record<string, (() => void)[]> = {};
  const video = {
    defaultPlaybackRate: 1,
    playbackRate: 1,
    play: vi.fn(play),
    pause: vi.fn(),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      (listeners[type] ??= []).push(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      listeners[type] = (listeners[type] ?? []).filter((known) => known !== listener);
    }),
  };
  const emit = (type: 'playing' | 'error') => (listeners[type] ?? []).slice().forEach((listener) => listener());
  return { video, emit, listeners };
}

function driver(play?: () => Promise<void>) {
  const outcomes: VideoOutcome[] = [];
  const fake = fakeVideo(play);
  const created = createVideoDriver({
    video: fake.video as unknown as VideoElementLike,
    onOutcome: (outcome) => void outcomes.push(outcome),
  });
  return { ...fake, driver: created, outcomes };
}

const refused = (name: string) => () => Promise.reject(new DOMException('refused', name));

const LOOK = { blurPx: 4, zoom: 1.06, brightness: 0.8, saturation: 1.05 };
const page = (still = false) => render(createElement(BackgroundVideo, { still, look: LOOK, onOutcome: vi.fn() }));
const videoOf = (tree: ReactNode) => findAll(tree, (el) => el.type === 'video')[0];
const flat = (value: unknown) => JSON.stringify(value ?? {}).replace(/\s/g, '');

describe('background-video — the driver starts the video (REQ-0216, REQ-0228)', () => {
  // @unit[background-video]
  it('sets the playback rate and the default rate to 0.34 and plays it (REQ-0216 happy)', () => {
    const { driver: d, video } = driver();
    d.start(false);
    expect([video.defaultPlaybackRate, video.playbackRate, video.play.mock.calls.length]).toEqual([0.34, 0.34, 1]);
  });

  // @unit[background-video]
  it('does not pause a video it plays (REQ-0216 happy)', () => {
    const { driver: d, video } = driver();
    d.start(false);
    expect([video.play.mock.calls.length, video.pause.mock.calls.length]).toEqual([1, 0]);
  });

  // @unit[background-video]
  it('pauses it at load with reduced motion and never plays it, still at 0.34 (REQ-0228 happy)', () => {
    const { driver: d, video } = driver();
    d.start(true);
    const calls = [video.pause.mock.calls.length, video.play.mock.calls.length];
    expect([...calls, video.defaultPlaybackRate, video.playbackRate]).toEqual([1, 0, 0.34, 0.34]);
  });

  // @unit[background-video]
  it('pauses a playing video when reduced motion turns on, with no reload (REQ-0230 happy)', () => {
    const { driver: d, video } = driver();
    d.start(false);
    d.setStill(true);
    expect([video.play.mock.calls.length, video.pause.mock.calls.length]).toEqual([1, 1]);
  });

  // @unit[background-video]
  it('plays it again when reduced motion turns off (REQ-0230 edge)', () => {
    const { driver: d, video } = driver();
    d.start(true);
    d.setStill(false);
    expect([video.pause.mock.calls.length, video.play.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('background-video — the outcome, reported once (REQ-0260, ADR-0020)', () => {
  // @unit[background-video]
  it('reports playing on the playing event, and only once across the loops', () => {
    const { driver: d, emit, outcomes } = driver();
    d.start(false);
    emit('playing');
    emit('playing');
    expect(outcomes).toEqual([{ kind: 'playing' }]);
  });

  // @unit[background-video]
  it('reports failed video_unavailable on the error event of the element (REQ-0217 happy)', () => {
    const { driver: d, emit, outcomes } = driver();
    d.start(false);
    emit('error');
    expect(outcomes).toEqual([{ kind: 'failed', code: 'video_unavailable' }]);
  });

  // @unit[background-video]
  it('reports failed autoplay_blocked when play() is refused with NotAllowedError (REQ-0217 error)', async () => {
    const { driver: d, outcomes } = driver(refused('NotAllowedError'));
    d.start(false);
    await settle();
    expect(outcomes).toEqual([{ kind: 'failed', code: 'autoplay_blocked' }]);
  });

  // @unit[background-video]
  it('does not count an AbortError, which a pause causes, as a failure: a later playing is still reported', async () => {
    const { driver: d, emit, outcomes } = driver(refused('AbortError'));
    d.start(false);
    await settle();
    const afterAbort = [...outcomes];
    emit('playing');
    expect([afterAbort, outcomes]).toEqual([[], [{ kind: 'playing' }]]);
  });

  // @unit[background-video]
  it('reports only the first outcome: an error after playing is dropped', () => {
    const { driver: d, emit, outcomes } = driver();
    d.start(false);
    emit('playing');
    emit('error');
    expect(outcomes).toEqual([{ kind: 'playing' }]);
  });

  // @unit[background-video]
  it('reports only the first outcome: a playing after an error is dropped', async () => {
    const { driver: d, emit, outcomes } = driver(refused('NotAllowedError'));
    d.start(false);
    emit('error');
    await settle();
    emit('playing');
    expect(outcomes).toEqual([{ kind: 'failed', code: 'video_unavailable' }]);
  });

  // @unit[background-video]
  it('has no time bound: a load that stalls reports nothing until the browser fires an event', () => {
    vi.useFakeTimers();
    const { driver: d, emit, outcomes } = driver();
    d.start(false);
    vi.advanceTimersByTime(3_600_000);
    const stalled = [...outcomes];
    emit('error');
    expect([stalled, outcomes]).toEqual([[], [{ kind: 'failed', code: 'video_unavailable' }]]);
  });

  // @unit[background-video]
  it('reports nothing by itself when reduced motion holds the video paused at load (the page records it)', () => {
    const { driver: d, video, outcomes } = driver();
    d.start(true);
    expect([video.pause.mock.calls.length, outcomes]).toEqual([1, []]);
  });
});

describe('background-video — dispose', () => {
  // @unit[background-video]
  it('detaches its listeners: nothing is reported after it', () => {
    const { driver: d, video, emit, outcomes } = driver();
    d.start(false);
    d.dispose();
    emit('playing');
    emit('error');
    expect([video.removeEventListener.mock.calls.length, outcomes]).toEqual([2, []]);
  });
});

describe('background-video — what it renders (REQ-0216, REQ-0211, REQ-0231)', () => {
  // @unit[background-video]
  it('is a muted, looping, inline <video> that preloads (REQ-0216 happy)', () => {
    const video = videoOf(page().tree);
    const props: Record<string, unknown> = video?.el.props ?? {};
    const { muted, loop, playsInline, preload, controls } = props;
    expect([muted, loop, playsInline, preload, controls]).toEqual([true, true, true, 'auto', undefined]);
  });

  // @unit[background-video]
  it('does not autoplay by attribute: the driver plays it, or pauses it with reduced motion (REQ-0228)', () => {
    const video = videoOf(page(true).tree);
    expect([Boolean(video), video?.el.props.autoPlay]).toEqual([true, undefined]);
  });

  // @unit[background-video]
  it('is served by the site itself: its source is a path of the site, never another origin (REQ-0211)', () => {
    const { tree } = page();
    const sources = findAll(tree, (el) => typeof el.props.src === 'string').map((found) => String(found.el.props.src));
    const own = sources.filter((src) => /^\/[^/]/.test(src));
    expect([sources.length > 0, own.length === sources.length]).toEqual([true, true]);
  });

  // @unit[background-video]
  it('is fixed behind the content (REQ-0216 edge)', () => {
    const video = videoOf(page().tree);
    const chain = video ? [...video.ancestors, video.el] : [];
    const fixed = chain.some((el) => {
      return /\bfixed\b/.test(String(el.props.className ?? '')) || /"position":"fixed"/.test(flat(el.props.style));
    });
    expect([Boolean(video), fixed]).toEqual([true, true]);
  });

  // @unit[background-video]
  it('applies the look it is given: blur, brightness, saturate and scale', () => {
    const video = videoOf(page().tree);
    const style = flat(video?.el.props.style);
    const parts = ['blur(4px)', 'brightness(0.8)', 'saturate(1.05)', 'scale(1.06)'];
    expect([Boolean(video), parts.filter((part) => !style.includes(part))]).toEqual([true, []]);
  });

  // @unit[background-video]
  it('covers the video with a dark radial vignette from rgba(13,23,34,0.45) to rgba(8,14,22,0.92) (REQ-0231 edge)', () => {
    const { tree } = page();
    const styles = findAll(tree, (el) => el.props.style !== undefined).map((found) => flat(found.el.props.style));
    const vignette = styles.filter((style) => style.includes('radial-gradient'));
    const colours = ['rgba(13,23,34,0.45)', 'rgba(8,14,22,0.92)'];
    expect([vignette.length, colours.filter((c) => !vignette.join('').includes(c))]).toEqual([1, []]);
  });
});

describe('background-video — nothing the visitor wrote reaches it (threat capture T and E)', () => {
  // @unit[background-video] @security[input-validation]
  it('renders no text and no dangerouslySetInnerHTML', () => {
    const { tree } = page();
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([Boolean(videoOf(tree)), unsafe]).toEqual([true, 0]);
  });
});
