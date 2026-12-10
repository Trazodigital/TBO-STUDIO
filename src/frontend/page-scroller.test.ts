// @unit[page-scroller]
// Unit tests of page-scroller (docs/design/frontend.md, "Page and presentation", D19 to D23 and ADR-0018,
// ADR-0019), written before the code. Requirements: REQ-0219 (one panel per wheel gesture or swipe, the
// trackpad's inertia is one gesture, below panel 3 the page scrolls natively), REQ-0220 (nothing outside the
// panel track is intercepted), REQ-0221 (keys and the scrollbar are never intercepted), REQ-0212, REQ-0223,
// REQ-0235, REQ-0243 (a request goes to its section, straight from panel 2 to the inquiry), REQ-0213 (a load
// without a fragment opens on panel 1), REQ-0224, REQ-0225, REQ-0226, REQ-0227 (the automatic centring and what
// suspends it), REQ-0228 and REQ-0230 (reduced motion: jumps, no centring, a change mid-glide jumps to the end),
// REQ-0241 and REQ-0242 (the lock while the menu is open), REQ-0218 (every glide ends on a rest point).
// Ranges and limits: wheel threshold 12 px, wheel quiet gap 140 ms, touch threshold 40 px, cooldown 80 ms,
// tolerance at the end of the panel track 20 px, scroll stop 150 ms, glide 0..1100 ms, panel progress 0..1.
// Threat capture T: the address fragment is looked up in a table of four, never used as a selector or rendered;
// interface capture crosses the trust boundary (input-validation).
//
// Assumptions: the unit is `createPageScroller({port})`; the port is the one the stub declares (its methods are
// the browser's, behind the narrow port the design asks for), the clock is `port.now()` and the frames are
// `port.requestFrame`, which the tests drive; setTimeout is the global one, faked. A section's rectangle `top` is
// from the top of the document. The track is the rectangle of `inicio` and progress = scrollY / (track height -
// window height); the rest points are progress 0, 0.475 and 1. A glide moves with `scrollTo(top, 'instant')` on
// each frame and ends exactly on the rest point; a request to go uses `scrollTo(top, 'smooth')` (`'instant'` with
// reduced motion, and for the address) and then `focusSection`. A gesture starts from the rest point nearest to the
// live scroll position and ends on the adjacent one; the end of a glide is 1100 ms after its start. Exactly 140 ms
// after the previous wheel event is not "more than 140"; the cooldown is measured from the end of the glide.
// A visitor's stop is 150 ms with no `scroll` event of the port; the scroller's own scrollTo calls do not make
// one in the tests, so what the port fires after the scroller's own centring (a `scroll` event) is the case "the
// page's own centrings are not the visitor's" tests through the count of centrings. The page's bottom end is the
// bottom of the footer's rectangle minus the window height. The progress is read two ways, `getProgress()` and the
// value a subscriber is told on a `scroll` event of the port; both are the clamped fraction.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SectionId } from './landing-page';
import {
  createPageScroller,
  type ScrollPort,
  type SectionRect,
  type TouchEventLike,
  type WheelEventLike,
} from './page-scroller';

const H = 800;
type RectId = SectionId | 'footer';
const RECTS: Record<RectId, SectionRect> = {
  inicio: { top: 0, height: 3040 },
  captura: { top: 3040, height: 700 },
  ventajas: { top: 3740, height: 600 },
  preguntas: { top: 4340, height: 900 },
  footer: { top: 5240, height: 300 },
};
/** The panel track is 3040 high: 2240 of scroll, so the rest points are 0, 0.475 x 2240 and 2240. */
const REST = [0, 1064, 2240];

interface Options {
  rects?: Partial<Record<RectId, SectionRect>>;
  scrollY?: number;
  hash?: string;
  busy?: boolean;
}

function world(options: Options = {}) {
  vi.useFakeTimers();
  const rects: Record<RectId, SectionRect> = Object.assign({}, RECTS, options.rects);
  const state = {
    scrollY: options.scrollY ?? 0,
    now: 0,
    hash: options.hash ?? '',
    busy: options.busy ?? false,
    active: false,
  };
  const wheels: ((event: WheelEventLike) => void)[] = [];
  const touches: ((event: TouchEventLike) => void)[] = [];
  const scrolls: (() => void)[] = [];
  const clicks: ((event: { insideInquiry: boolean }) => void)[] = [];
  const hashes: ((hash: string) => void)[] = [];
  const registered: string[] = [];
  const calls: { top: number; behavior: 'smooth' | 'instant' }[] = [];
  const overflow: string[] = [];
  const focused: SectionId[] = [];
  const restoration: string[] = [];
  let frames: { handle: number; callback: (time: number) => void }[] = [];
  let nextHandle = 1;
  const listen = <T>(name: string, list: T[], handler: T) => {
    registered.push(name);
    list.push(handler);
    return () => void list.splice(list.indexOf(handler), 1);
  };
  const port: ScrollPort = {
    scrollY: () => state.scrollY,
    windowHeight: () => H,
    rect: (id) => rects[id],
    scrollTo: (top, behavior) => {
      calls.push({ top, behavior });
      state.scrollY = top;
    },
    onWheel: (handler) => listen('wheel', wheels, handler),
    onTouch: (handler) => listen('touch', touches, handler),
    onScroll: (handler) => listen('scroll', scrolls, handler),
    onClick: (handler) => listen('click', clicks, handler),
    onHashChange: (handler) => listen('hashchange', hashes, handler),
    hash: () => state.hash,
    setRootOverflow: (value) => void overflow.push(value),
    setScrollRestoration: (value) => void restoration.push(value),
    activeElementInInquiry: () => state.active,
    focusSection: (id) => void focused.push(id),
    now: () => state.now,
    requestFrame: (callback) => {
      frames.push({ handle: nextHandle, callback });
      nextHandle += 1;
      return nextHandle - 1;
    },
    cancelFrame: (handle) => {
      frames = frames.filter((frame) => frame.handle !== handle);
    },
  };
  const scroller = createPageScroller({ port });
  const attach = (reducedMotion = false) => scroller.attach({ reducedMotion, inquiryBusy: () => state.busy });
  const advance = (ms: number) => {
    for (let i = 0; i < ms; i += 1) {
      state.now += 1;
      vi.advanceTimersByTime(1);
      if (state.now % 10 === 0) {
        const due = frames;
        frames = [];
        due.forEach((frame) => frame.callback(state.now));
      }
    }
  };
  const wheel = (deltaY: number) => {
    const event = { deltaY, preventDefault: vi.fn() };
    wheels.slice().forEach((handler) => handler(event));
    return event;
  };
  const touch = (phase: TouchEventLike['phase'], y: number) => {
    const event = { phase, y, preventDefault: vi.fn() };
    touches.slice().forEach((handler) => handler(event));
    return event;
  };
  const scroll = () => scrolls.slice().forEach((handler) => handler());
  const click = (insideInquiry: boolean) => clicks.slice().forEach((handler) => handler({ insideInquiry }));
  const hashchange = (hash: string) => {
    state.hash = hash;
    hashes.slice().forEach((handler) => handler(hash));
  };
  const drag = (from: number, to: number) => {
    touch('start', from);
    const move = touch('move', to);
    touch('end', to);
    return move;
  };
  /** The visitor scrolls to `y` and stops: a scroll event, then 150 ms. */
  const stopAt = (y: number, wait = 150) => {
    state.scrollY = y;
    scroll();
    advance(wait);
  };
  const smooth = () => calls.filter((call) => call.behavior === 'smooth');
  return {
    scroller,
    state,
    rects,
    calls,
    overflow,
    focused,
    restoration,
    registered,
    handlers: { wheels, touches, scrolls, clicks, hashes },
    attach,
    advance,
    wheel,
    touch,
    scroll,
    click,
    hashchange,
    drag,
    stopAt,
    smooth,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('page-scroller — one glide per wheel gesture (REQ-0219, wheel threshold 12 px, glide 1100 ms)', () => {
  // @unit[page-scroller]
  it('glides from panel 1 to panel 2 on a wheel gesture down, in steps, and stops stopping the default (REQ-0219 happy)', () => {
    const w = world();
    w.attach();
    const event = w.wheel(40);
    w.advance(100);
    const early = w.state.scrollY;
    w.advance(1000);
    const prevented = event.preventDefault.mock.calls.length;
    expect([prevented, early > 0 && early < 1064, w.state.scrollY]).toEqual([1, true, 1064]);
  });

  // @unit[page-scroller]
  it('moves forward only, never past the rest point, with instant steps, and stops at 1100 ms (REQ-0218)', () => {
    const w = world();
    w.attach();
    w.wheel(40);
    w.advance(1100);
    const tops = w.calls.map((call) => call.top);
    const settled = w.calls.length;
    w.advance(500);
    const ordered = tops.every((top, i) => top >= 0 && top <= 1064 && (i === 0 || top >= (tops[i - 1] ?? 0)));
    const instant = w.calls.every((call) => call.behavior === 'instant');
    expect([ordered, instant, tops.at(-1), w.calls.length - settled]).toEqual([true, true, 1064, 0]);
  });

  // @unit[page-scroller]
  it.each([
    [1064, -40, 0],
    [2240, -40, 1064],
  ])('glides one panel up from %i on a wheel gesture of %i, to %i (REQ-0219 happy)', (from, delta, to) => {
    const w = world({ scrollY: from });
    w.attach();
    w.wheel(delta);
    w.advance(1100);
    expect(w.state.scrollY).toBe(to);
  });

  // @unit[page-scroller]
  it('is one gesture from the first wheel event of a trackpad, however long its inertia lasts (REQ-0219 edge)', () => {
    const w = world();
    w.attach();
    for (let t = 0; t <= 1200; t += 100) {
      w.wheel(40);
      w.advance(100);
    }
    const afterInertia = w.state.scrollY;
    w.advance(41);
    w.wheel(40);
    w.advance(1100);
    expect([afterInertia, w.state.scrollY]).toEqual([1064, 2240]);
  });

  // @unit[page-scroller]
  it('starts a gesture only when more than 140 ms passed since the previous wheel event, of any size', () => {
    const w = world();
    w.attach();
    w.wheel(5);
    w.advance(140);
    w.wheel(40);
    w.advance(141);
    const refused = w.calls.length;
    w.wheel(40);
    w.advance(1100);
    expect([refused, w.state.scrollY]).toEqual([0, 1064]);
  });

  // @unit[page-scroller]
  it('starts a gesture at |delta| 12 px, the minimum, down and up (wheel threshold)', () => {
    const down = world();
    down.attach();
    down.wheel(12);
    down.advance(1100);
    const up = world({ scrollY: 1064 });
    up.attach();
    up.wheel(-12);
    up.advance(1100);
    expect([down.state.scrollY, up.state.scrollY]).toEqual([1064, 0]);
  });

  // @unit[page-scroller]
  it.each([11, -11, 0, 1])('prevents a %i px wheel but starts no glide (just outside the threshold)', (delta) => {
    const w = world({ scrollY: 1064 });
    w.attach();
    const event = w.wheel(delta);
    w.advance(1200);
    expect([event.preventDefault.mock.calls.length, w.calls.length, w.state.scrollY]).toEqual([1, 0, 1064]);
  });

  // @unit[page-scroller]
  it('ignores a gesture while a glide runs (REQ-0219)', () => {
    const w = world();
    w.attach();
    w.wheel(40);
    w.advance(500);
    w.wheel(40);
    w.advance(1100);
    expect(w.state.scrollY).toBe(1064);
  });

  // @unit[page-scroller]
  it.each([
    [0, 40, 1064],
    [300, 40, 1064],
    [700, 40, 2240],
    [700, -40, 0],
    [1500, 40, 2240],
    [1500, -40, 0],
  ])('glides from the nearest rest point to the adjacent one: at %i with %i it ends on %i', (from, delta, to) => {
    const w = world({ scrollY: from });
    w.attach();
    w.wheel(delta);
    w.advance(1100);
    expect(w.state.scrollY).toBe(to);
  });

  // @unit[page-scroller]
  it('leaves the first panel where it is on a wheel gesture up, with nothing above it (progress min)', () => {
    const w = world({ scrollY: 0 });
    w.attach();
    w.wheel(-40);
    w.advance(1200);
    w.wheel(40);
    w.advance(1100);
    expect([w.calls.every((call) => call.top >= 0), w.state.scrollY]).toEqual([true, 1064]);
  });
});

describe('page-scroller — one glide per swipe (touch threshold 40 px, cooldown 80 ms)', () => {
  // @unit[page-scroller]
  it.each([
    [39, 0],
    [40, 1064],
    [100, 1064],
  ])('a drag of %i px up the screen leaves the page at %i, after 1100 ms (touch threshold)', (distance, to) => {
    const w = world();
    w.attach();
    w.drag(500, 500 - distance);
    w.advance(1100);
    expect([w.registered.includes('touch'), w.state.scrollY]).toEqual([true, to]);
  });

  // @unit[page-scroller]
  it('glides up on a drag down the screen of 40 px (REQ-0219 happy)', () => {
    const w = world({ scrollY: 1064 });
    w.attach();
    w.drag(300, 340);
    w.advance(1100);
    expect(w.state.scrollY).toBe(0);
  });

  // @unit[page-scroller]
  it('spends the rest of a drag: it moves one panel however far the finger goes (D19)', () => {
    const w = world();
    w.attach();
    w.touch('start', 700);
    w.touch('move', 650);
    w.advance(1100);
    w.touch('move', 300);
    w.touch('end', 300);
    w.advance(1100);
    expect(w.state.scrollY).toBe(1064);
  });

  // @unit[page-scroller]
  it('prevents the default of a touch move over the panel track (REQ-0220)', () => {
    const w = world();
    w.attach();
    w.touch('start', 500);
    const move = w.touch('move', 480);
    expect(move.preventDefault.mock.calls.length).toBeGreaterThan(0);
  });

  // @unit[page-scroller]
  it('ignores a gesture 79 ms after a glide ended, and accepts one 81 ms after (cooldown 80 ms)', () => {
    const early = world();
    early.attach();
    early.drag(500, 450);
    early.advance(1100 + 79);
    early.drag(500, 450);
    early.advance(1200);
    const late = world();
    late.attach();
    late.drag(500, 450);
    late.advance(1100 + 81);
    late.drag(500, 450);
    late.advance(1100);
    expect([early.state.scrollY, late.state.scrollY]).toEqual([1064, 2240]);
  });
});

describe('page-scroller — only over the panel track, tolerance 20 px (REQ-0219, REQ-0220)', () => {
  // @unit[page-scroller]
  it.each([
    [2260, -40, 1],
    [2261, -40, 0],
    [2219, 40, 1],
    [2220, 40, 0],
    [2240, 40, 0],
    [0, -40, 1],
  ])('at %i a wheel of %i is prevented %i time(s) (tolerance 20 px at the end of the track)', (y, delta, times) => {
    const w = world({ scrollY: y });
    w.attach();
    const event = w.wheel(delta);
    expect([w.registered.includes('wheel'), event.preventDefault.mock.calls.length]).toEqual([true, times]);
  });

  // @unit[page-scroller]
  it('glides up from 20 px past the end of the track (REQ-0219)', () => {
    const w = world({ scrollY: 2260 });
    w.attach();
    w.wheel(-40);
    w.advance(1100);
    expect(w.state.scrollY).toBe(1064);
  });

  // @unit[page-scroller]
  it('lets the page scroll natively below panel 3: a gesture down is not intercepted (REQ-0219 edge)', () => {
    const w = world({ scrollY: 2240 });
    w.attach();
    const event = w.wheel(60);
    w.advance(1200);
    const prevented = event.preventDefault.mock.calls.length;
    expect([w.registered.includes('wheel'), prevented, w.calls.length]).toEqual([true, 0, 0]);
  });

  // @unit[page-scroller]
  it.each([2300, 3200, 3900, 4500, 4740])('intercepts no wheel and no touch at %i, past the panel track', (y) => {
    const w = world({ scrollY: y });
    w.attach();
    const wheels = [w.wheel(100), w.wheel(-100)];
    w.advance(200);
    const moves = [w.drag(500, 400), w.drag(400, 500)];
    w.advance(1200);
    const prevented = [...wheels, ...moves].map((event) => event.preventDefault.mock.calls.length);
    expect([w.registered.includes('wheel'), prevented, w.calls.length]).toEqual([true, [0, 0, 0, 0], 0]);
  });

  // @unit[page-scroller]
  it('registers no key listener: the keys and the scrollbar scroll natively (REQ-0221)', () => {
    const w = world();
    w.attach();
    expect([...new Set(w.registered)].sort()).toEqual(['click', 'hashchange', 'scroll', 'touch', 'wheel']);
  });

  // @unit[page-scroller]
  it('detaches every listener on dispose', () => {
    const w = world();
    w.attach();
    const before = Object.values(w.handlers).reduce((total, list) => total + list.length, 0);
    w.scroller.dispose();
    const after = Object.values(w.handlers).reduce((total, list) => total + list.length, 0);
    expect([before > 0, after]).toEqual([true, 0]);
  });
});

describe('page-scroller — reduced motion (REQ-0228, REQ-0230)', () => {
  // @unit[page-scroller]
  it('jumps to the adjacent rest point at once, without frames, on a wheel gesture', () => {
    const w = world();
    w.attach(true);
    w.wheel(40);
    const at = [...w.calls];
    w.advance(2000);
    expect([at, w.calls.length]).toEqual([[{ top: 1064, behavior: 'instant' }], 1]);
  });

  // @unit[page-scroller]
  it('jumps a glide to its end when the preference turns on during it (REQ-0230 happy)', () => {
    const w = world();
    w.attach();
    w.wheel(40);
    w.advance(300);
    const mid = w.state.scrollY;
    w.scroller.setReducedMotion(true);
    const jumped = w.state.scrollY;
    const calls = w.calls.length;
    w.advance(1000);
    expect([mid < 1064, jumped, w.calls.length - calls]).toEqual([true, 1064, 0]);
  });

  // @unit[page-scroller]
  it('glides again when the preference turns off (REQ-0230 edge)', () => {
    const w = world();
    w.attach(true);
    w.scroller.setReducedMotion(false);
    w.wheel(40);
    w.advance(100);
    const early = w.state.scrollY;
    w.advance(1000);
    expect([early > 0 && early < 1064, w.state.scrollY]).toEqual([true, 1064]);
  });
});

describe('page-scroller — going to a section (REQ-0212, REQ-0223, REQ-0235, REQ-0243)', () => {
  const TOPS: [SectionId, number][] = [
    ['inicio', 0],
    ['captura', 3040],
    ['ventajas', 3740],
    ['preguntas', 4340],
  ];

  // @unit[page-scroller]
  it.each(TOPS)('scrolls smoothly to the top of %s, %i, and moves the focus there (ADR-0018)', (section, top) => {
    const w = world({ scrollY: 2000 });
    w.attach();
    w.scroller.request({ kind: 'go', section });
    expect([w.calls, w.focused]).toEqual([[{ top, behavior: 'smooth' }], [section]]);
  });

  // @unit[page-scroller]
  it.each(TOPS)('jumps at once to %s, %i, with reduced motion (REQ-0228)', (section, top) => {
    const w = world({ scrollY: 2000 });
    w.attach(true);
    w.scroller.request({ kind: 'go', section });
    expect([w.calls, w.focused]).toEqual([[{ top, behavior: 'instant' }], [section]]);
  });

  // @unit[page-scroller]
  it('goes from panel 2 straight to the inquiry, without stopping at panel 3 (REQ-0223 edge)', () => {
    const w = world({ scrollY: 1064 });
    w.attach();
    w.scroller.request({ kind: 'go', section: 'captura' });
    w.advance(2000);
    expect(w.calls).toEqual([{ top: 3040, behavior: 'smooth' }]);
  });
});

describe('page-scroller — the address (REQ-0213, threat capture T, D23)', () => {
  // @unit[page-scroller]
  it('opens a load without a fragment on panel 1: scroll restoration is manual and nothing moves (REQ-0213)', () => {
    const w = world({ hash: '' });
    w.attach();
    expect([w.restoration, w.calls.length, w.registered.includes('hashchange')]).toEqual([['manual'], 0, true]);
  });

  // @unit[page-scroller]
  it.each([
    ['#inicio', 0],
    ['#captura', 3040],
    ['#ventajas', 3740],
    ['#preguntas', 4340],
  ])('goes at once to the section of the address %s, to %i', (hash, top) => {
    const w = world({ hash, scrollY: 100 });
    w.attach();
    expect(w.calls).toEqual([{ top, behavior: 'instant' }]);
  });

  // @unit[page-scroller] @security[input-validation]
  it.each([
    '#',
    '#nope',
    '#CAPTURA',
    '#captura ',
    '#captura, body',
    '#captura/../x',
    '#<img src=x onerror=alert(1)>',
    '#"><script>alert(1)</script>',
    '#captura%20',
    'captura',
  ])('ignores the fragment %j: it is not one of the four, never a selector, nothing moves', (hash) => {
    const w = world({ hash, scrollY: 100 });
    w.attach();
    w.hashchange(hash);
    expect([w.restoration, w.registered.includes('hashchange'), w.calls.length, w.focused.length]).toEqual([
      ['manual'],
      true,
      0,
      0,
    ]);
  });

  // @unit[page-scroller] @security[input-validation]
  it('follows a hashchange to one of the four and ignores any other', () => {
    const w = world({ scrollY: 100 });
    w.attach();
    w.hashchange('#nope');
    const ignored = w.calls.length;
    w.hashchange('#preguntas');
    expect([ignored, w.calls]).toEqual([0, [{ top: 4340, behavior: 'instant' }]]);
  });
});

describe('page-scroller — the lock while the menu is open (REQ-0241, REQ-0242)', () => {
  // @unit[page-scroller]
  it('hides the root overflow on lock and restores it on unlock, without moving the page', () => {
    const w = world({ scrollY: 1234 });
    w.attach();
    w.scroller.request({ kind: 'lock' });
    w.scroller.request({ kind: 'unlock' });
    expect([w.overflow, w.calls.length, w.state.scrollY]).toEqual([['hidden', ''], 0, 1234]);
  });

  // @unit[page-scroller]
  it('suspends the glide while locked and resumes it after unlock (REQ-0241)', () => {
    const w = world();
    w.attach();
    w.scroller.request({ kind: 'lock' });
    w.wheel(40);
    w.advance(1200);
    const locked = w.state.scrollY;
    w.scroller.request({ kind: 'unlock' });
    w.wheel(40);
    w.advance(1100);
    expect([locked, w.state.scrollY]).toEqual([0, 1064]);
  });
});

describe('page-scroller — the panel progress, 0..1', () => {
  // @unit[page-scroller]
  it.each([
    [0, 0],
    [560, 0.25],
    [1120, 0.5],
    [2240, 1],
    [3000, 1],
    [-5, 0],
  ])('is the fraction of the track scrolled: at %i, %f (clamped to 0..1)', (y, progress) => {
    const w = world({ scrollY: y });
    w.attach();
    const seen: number[] = [];
    w.scroller.subscribe((value) => void seen.push(value));
    w.scroll();
    const clean = (value?: number) => (value === undefined ? Number.NaN : Math.round(value * 1e9) / 1e9 + 0);
    expect([clean(w.scroller.getProgress()), seen.length, clean(seen[0])]).toEqual([progress, 1, progress]);
  });

  // @unit[page-scroller]
  it('tells its subscribers on every scroll, until they unsubscribe', () => {
    const w = world();
    w.attach();
    const seen: number[] = [];
    const stop = w.scroller.subscribe((progress) => void seen.push(progress));
    w.state.scrollY = 1120;
    w.scroll();
    stop();
    w.state.scrollY = 2240;
    w.scroll();
    expect(seen).toEqual([0.5]);
  });

  // @unit[page-scroller]
  it('tells its subscribers the progress of a glide, within 0..1, ending on the rest point 0.475', () => {
    const w = world();
    w.attach();
    const seen: number[] = [];
    w.scroller.subscribe((progress) => void seen.push(progress));
    w.wheel(40);
    w.advance(1100);
    const inside = seen.every((progress) => progress >= 0 && progress <= 1);
    expect([seen.length > 1, inside, seen.at(-1)]).toEqual([true, true, 0.475]);
  });
});

describe('page-scroller — the automatic centring (REQ-0224, REQ-0225, REQ-0226, ADR-0019, scroll stop 150 ms)', () => {
  const CAPTURA_FITS = { captura: { top: 3040, height: 600 } };
  const TIE = {
    ventajas: { top: 3740, height: 600 },
    preguntas: { top: 4340, height: 600 },
    footer: { top: 4940, height: 300 },
  };

  // @unit[page-scroller]
  it('centres advantages, which fits, when the visitor stops with it filling most of the window (REQ-0224 happy)', () => {
    const w = world();
    w.attach();
    w.stopAt(3600);
    expect(w.calls).toEqual([{ top: 3640, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('centres it too when the visitor comes from below (REQ-0224 happy)', () => {
    const w = world();
    w.attach();
    w.stopAt(3900);
    expect(w.calls).toEqual([{ top: 3640, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('waits for the stop: nothing at 149 ms, the centring at 150 ms', () => {
    const w = world();
    w.attach();
    w.stopAt(3600, 149);
    const early = w.calls.length;
    w.advance(1);
    expect([early, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('starts the 150 ms again on every scroll event of the visitor', () => {
    const w = world();
    w.attach();
    w.stopAt(3600, 100);
    w.scroll();
    w.advance(149);
    const early = w.calls.length;
    w.advance(1);
    expect([early, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('does not take its own centring for the visitor: one centring, not a loop (ADR-0019)', () => {
    const w = world();
    w.attach();
    w.stopAt(3600);
    w.scroll();
    w.advance(150);
    expect(w.calls.length).toBe(1);
  });

  // @unit[page-scroller]
  it('centres the earlier of two sections that fill the same share of the window (D21)', () => {
    const w = world({ rects: TIE });
    w.attach();
    w.stopAt(3940);
    expect(w.calls).toEqual([{ top: 3640, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('centres the questions when they fill most of the window and fit (REQ-0224)', () => {
    const w = world({ rects: TIE });
    w.attach();
    w.stopAt(4200);
    expect(w.calls).toEqual([{ top: 4240, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('centres the inquiry when it fits and the visitor does not interact with it (REQ-0224)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.stopAt(3000);
    expect(w.calls).toEqual([{ top: 2940, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('centres a section exactly as high as the window, to its own top (the limit of "fits")', () => {
    const w = world({ rects: { ventajas: { top: 3740, height: 800 } } });
    w.attach();
    w.stopAt(3700);
    expect(w.calls).toEqual([{ top: 3740, behavior: 'smooth' }]);
  });

  // @unit[page-scroller]
  it('leaves a section 1 px taller than the window where the visitor left it (just outside, REQ-0224 edge)', () => {
    const w = world({ rects: { ventajas: { top: 3740, height: 801 } } });
    w.attach();
    w.stopAt(3700);
    const tall = w.calls.length;
    const fits = world({ rects: { ventajas: { top: 3740, height: 800 } } });
    fits.attach();
    fits.stopAt(3700);
    expect([tall, fits.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('leaves the inquiry where the visitor left it when it is taller than the window (REQ-0224 edge, REQ-0226)', () => {
    const w = world({ rects: { captura: { top: 3040, height: 1200 } } });
    w.attach();
    w.stopAt(3300);
    const tall = w.calls.length;
    const fits = world({ rects: CAPTURA_FITS });
    fits.attach();
    fits.stopAt(3000);
    expect([tall, fits.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('measures the height at every stop, never only at load: a section that stops fitting is left alone (REQ-0226 error)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.rects.captura = { top: 3040, height: 1200 };
    w.stopAt(3000);
    const grown = w.calls.length;
    w.rects.captura = { top: 3040, height: 600 };
    w.stopAt(3000);
    expect([grown, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('starts no centring from a change of height alone, with no stop of the visitor (REQ-0227 edge)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.state.scrollY = 3000;
    w.rects.captura = { top: 3040, height: 500 };
    w.advance(1000);
    const none = w.calls.length;
    w.stopAt(3000);
    expect([none, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('never centres the panel track, which does not fit (REQ-0224)', () => {
    const w = world();
    w.attach();
    w.stopAt(1000);
    const track = w.calls.length;
    w.stopAt(3600);
    expect([track, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('does not move to the footer, nor leave it for the section above it, when it fills most (REQ-0225 happy)', () => {
    const footer = { footer: { top: 4940, height: 700 }, preguntas: { top: 4340, height: 600 } };
    const w = world({ rects: footer });
    w.attach();
    w.stopAt(4800);
    const none = w.calls.length;
    const other = world();
    other.attach();
    other.stopAt(3600);
    expect([none, other.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('centres nothing at the bottom end of the page, where the footer must stay in view (REQ-0225 happy)', () => {
    const w = world({ rects: TIE });
    w.attach();
    w.stopAt(4440);
    const bottom = w.calls.length;
    const above = world({ rects: TIE });
    above.attach();
    above.stopAt(4200);
    expect([bottom, above.calls.length]).toEqual([0, 1]);
  });
});

describe('page-scroller — what suspends the centring (REQ-0227, REQ-0228, REQ-0241)', () => {
  const CAPTURA_FITS = { captura: { top: 3040, height: 600 } };
  const baseline = () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.stopAt(3000);
    return w.calls.length;
  };

  // @unit[page-scroller]
  it('centres the inquiry when nothing suspends it (the baseline of the cases below)', () => {
    expect(baseline()).toBe(1);
  });

  // @unit[page-scroller]
  it('centres nothing while the active element is inside the inquiry (REQ-0227 happy)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.state.active = true;
    w.stopAt(3000);
    expect([baseline(), w.calls.length]).toEqual([1, 0]);
  });

  // @unit[page-scroller]
  it('centres nothing after a press inside the inquiry, until a press outside it (REQ-0227 edge, D22)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.click(true);
    w.stopAt(3000);
    const inside = w.calls.length;
    w.click(false);
    w.stopAt(3000);
    expect([inside, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('centres nothing while the inquiry says it is busy: a session, a proposal or a pending send (REQ-0227 edge)', () => {
    const w = world({ rects: CAPTURA_FITS, busy: true });
    w.attach();
    w.stopAt(3000);
    const busy = w.calls.length;
    w.state.busy = false;
    w.stopAt(3000);
    expect([busy, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('centres nothing with reduced motion (REQ-0228 edge)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach(true);
    w.stopAt(3000);
    expect([baseline(), w.calls.length]).toEqual([1, 0]);
  });

  // @unit[page-scroller]
  it('centres nothing while the menu is open, and again once it is closed (REQ-0241)', () => {
    const w = world({ rects: CAPTURA_FITS });
    w.attach();
    w.scroller.request({ kind: 'lock' });
    w.stopAt(3000);
    const locked = w.calls.length;
    w.scroller.request({ kind: 'unlock' });
    w.stopAt(3000);
    expect([locked, w.calls.length]).toEqual([0, 1]);
  });

  // @unit[page-scroller]
  it('centres nothing while a glide runs', () => {
    const w = world();
    w.attach();
    w.wheel(40);
    w.advance(100);
    w.scroll();
    w.advance(150);
    expect([w.registered.includes('scroll'), w.smooth().length]).toEqual([true, 0]);
  });
});

describe('page-scroller — the rest points (D18)', () => {
  // @unit[page-scroller]
  it('has the three rest points at 0, 0.475 and 1 of a track of 2240 px of scroll', () => {
    const reached: number[] = [];
    const gestures = [
      [0, 40],
      [1064, 40],
      [2240, -40],
    ] as const;
    for (const [from, delta] of gestures) {
      const w = world({ scrollY: from });
      w.attach();
      w.wheel(delta);
      w.advance(1100);
      reached.push(w.state.scrollY);
    }
    expect([reached, REST]).toEqual([
      [1064, 2240, 1064],
      [0, 1064, 2240],
    ]);
  });
});
