// @unit[page-scroller] @sdoc[REQ-0212] @sdoc[REQ-0213] @sdoc[REQ-0219] @sdoc[REQ-0220] @sdoc[REQ-0221] @sdoc[REQ-0223]
// @sdoc[REQ-0224] @sdoc[REQ-0225] @sdoc[REQ-0226] @sdoc[REQ-0227] @sdoc[REQ-0228] @sdoc[REQ-0230] @sdoc[REQ-0235]
// @sdoc[REQ-0241] @sdoc[REQ-0242] @sdoc[REQ-0243]
// Owns the document's scroll for the presentation (docs/design/frontend.md, "Page and presentation"):
// one glide per gesture over the panel track, the move to a section or to the one in the address, the lock
// while the menu is open and the automatic centring when the visitor stops (ADR-0018, ADR-0019).
//
// Assumptions (coder): the end of a glide is a timer of 1100 ms from its start, not the first frame past
// it, so a glide always ends exactly on its rest point whatever the frame times; a glide starts from the
// live scroll position; a gesture with no panel to go to in its direction (below the last rest point, above
// the first) goes to the nearest rest point, so a page left between two by the scrollbar is never stuck;
// the scroll events that follow the scroller's own scrollTo calls, for one second, are its own and are not
// a stop of the visitor (ADR-0019: the page's own glides, jumps and centrings are not the visitor's).
import type { SectionId } from './landing-page';

export interface SectionRect {
  /** Distance from the top of the document, whatever the scroll position. */
  top: number;
  height: number;
}

export interface WheelEventLike {
  deltaY: number;
  preventDefault(): void;
}

export interface TouchEventLike {
  phase: 'start' | 'move' | 'end';
  y: number;
  preventDefault(): void;
}

/** The narrow port over the browser's window and document. */
export interface ScrollPort {
  scrollY(): number;
  windowHeight(): number;
  rect(id: SectionId | 'footer'): SectionRect;
  scrollTo(top: number, behavior: 'smooth' | 'instant'): void;
  onWheel(handler: (event: WheelEventLike) => void): () => void;
  onTouch(handler: (event: TouchEventLike) => void): () => void;
  onScroll(handler: () => void): () => void;
  onClick(handler: (event: { insideInquiry: boolean }) => void): () => void;
  onHashChange(handler: (hash: string) => void): () => void;
  hash(): string;
  setRootOverflow(value: 'hidden' | ''): void;
  setScrollRestoration(value: 'manual'): void;
  activeElementInInquiry(): boolean;
  focusSection(id: SectionId): void;
  now(): number;
  requestFrame(callback: (time: number) => void): number;
  cancelFrame(handle: number): void;
}

export type ScrollRequest = { kind: 'go'; section: SectionId } | { kind: 'lock' } | { kind: 'unlock' };

export interface PageScroller {
  attach(options: { reducedMotion: boolean; inquiryBusy: () => boolean }): void;
  request(request: ScrollRequest): void;
  setReducedMotion(reduced: boolean): void;
  getProgress(): number;
  subscribe(listener: (progress: number) => void): () => void;
  dispose(): void;
}

const GLIDE_MS = 1100;
const WHEEL_MIN_PX = 12;
const WHEEL_QUIET_MS = 140;
const TOUCH_MIN_PX = 40;
const COOLDOWN_MS = 80;
const END_TOLERANCE_PX = 20;
const STOP_MS = 150;
/** How long after its own scrollTo a scroll event is still the scroller's own. */
const OWN_SCROLL_MS = 1000;
/** D18: the three rest points, as a fraction of the panel track. */
const REST_PROGRESS: readonly number[] = [0, 0.475, 1];

/** D23: the only fragments the address may name; anything else is ignored, never used as a selector. */
const FRAGMENTS: ReadonlyMap<string, SectionId> = new Map<string, SectionId>([
  ['#inicio', 'inicio'],
  ['#captura', 'captura'],
  ['#ventajas', 'ventajas'],
  ['#preguntas', 'preguntas'],
]);

/** D21: the parts of the page the centring considers, in page order. */
const PARTS: readonly (SectionId | 'footer')[] = ['inicio', 'captura', 'ventajas', 'preguntas', 'footer'];
const CENTRED: ReadonlySet<SectionId | 'footer'> = new Set<SectionId | 'footer'>(['captura', 'ventajas', 'preguntas']);

/** Fast at the start, slow at the end (D20). */
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

interface Glide {
  from: number;
  to: number;
  startedAt: number;
  frame: number;
  timer: ReturnType<typeof setTimeout>;
}

export function createPageScroller(deps: { port: ScrollPort }): PageScroller {
  const { port } = deps;
  const listeners = new Set<(progress: number) => void>();
  const detach: (() => void)[] = [];
  let attached = false;
  let reduced = false;
  let inquiryBusy: () => boolean = () => false;
  let locked = false;
  let glide: Glide | null = null;
  let glideEndedAt = Number.NEGATIVE_INFINITY;
  let lastWheelAt = Number.NEGATIVE_INFINITY;
  let touchStartY: number | null = null;
  let touchSpent = false;
  let pressedInInquiry = false;
  let ownUntil = Number.NEGATIVE_INFINITY;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;

  /** The panel track is the rectangle of `inicio`; its scroll range is its height less the window's. */
  function track() {
    const rect = port.rect('inicio');
    const range = Math.max(rect.height - port.windowHeight(), 0);
    return { top: rect.top, range, end: rect.top + range };
  }

  function progress(): number {
    const { top, range } = track();
    return range === 0 ? 0 : clamp01((port.scrollY() - top) / range);
  }

  function notify(): void {
    const value = progress();
    listeners.forEach((listener) => listener(value));
  }

  /** Every scrollTo of the scroller's own goes through here: it is told apart from the visitor's scrolling. */
  function moveTo(top: number, behavior: 'smooth' | 'instant'): void {
    ownUntil = port.now() + OWN_SCROLL_MS;
    port.scrollTo(top, behavior);
    notify();
  }

  function endGlide(): void {
    if (glide === null) return;
    const { to, frame, timer } = glide;
    glide = null;
    clearTimeout(timer);
    port.cancelFrame(frame);
    moveTo(to, 'instant'); // every glide ends exactly on its rest point (REQ-0218)
    glideEndedAt = port.now();
  }

  function step(time: number): void {
    if (glide === null) return;
    const t = clamp01((time - glide.startedAt) / GLIDE_MS);
    moveTo(glide.from + (glide.to - glide.from) * ease(t), 'instant');
    if (glide !== null) glide.frame = port.requestFrame(step);
  }

  function beginGlide(to: number): void {
    if (reduced) {
      moveTo(to, 'instant'); // REQ-0228: a jump to the adjacent rest point
      glideEndedAt = port.now();
      return;
    }
    glide = {
      from: port.scrollY(),
      to,
      startedAt: port.now(),
      frame: port.requestFrame(step),
      timer: setTimeout(endGlide, GLIDE_MS),
    };
  }

  /** One gesture: from the rest point nearest to the live position to the adjacent one (D19). */
  function gesture(direction: 1 | -1): void {
    if (glide !== null || port.now() - glideEndedAt < COOLDOWN_MS) return;
    const { top, range } = track();
    const points = REST_PROGRESS.map((fraction) => top + fraction * range);
    const y = port.scrollY();
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(y - point) < Math.abs(y - (points[nearest] ?? point))) nearest = index;
    });
    const target = points[nearest + direction] ?? points[nearest];
    if (target === undefined || Math.abs(target - y) < 1) return;
    beginGlide(target);
  }

  /** REQ-0219, REQ-0220: only over the panel track, and never downward within 20 px of its end. */
  function interceptable(down: boolean): boolean {
    const { end } = track();
    const y = port.scrollY();
    return down ? y < end - END_TOLERANCE_PX : y <= end + END_TOLERANCE_PX;
  }

  function onWheel(event: WheelEventLike): void {
    if (locked) return;
    const down = event.deltaY >= 0;
    if (!interceptable(down)) return;
    event.preventDefault();
    const at = port.now();
    const quiet = at - lastWheelAt;
    lastWheelAt = at; // a trackpad's inertia tail keeps renewing the gap: it is one gesture
    if (Math.abs(event.deltaY) < WHEEL_MIN_PX || quiet <= WHEEL_QUIET_MS) return;
    gesture(down ? 1 : -1);
  }

  function onTouch(event: TouchEventLike): void {
    if (locked) return;
    if (event.phase === 'start') {
      touchStartY = event.y;
      touchSpent = false;
      return;
    }
    if (event.phase === 'end') {
      touchStartY = null;
      touchSpent = false;
      return;
    }
    if (touchStartY === null) return;
    const distance = touchStartY - event.y; // a finger moving up scrolls the page down
    const down = distance >= 0;
    if (!interceptable(down)) return;
    event.preventDefault();
    if (touchSpent || Math.abs(distance) < TOUCH_MIN_PX) return;
    touchSpent = true; // the rest of this drag is spent, whatever came of it (D19)
    gesture(down ? 1 : -1);
  }

  /** REQ-0224 to REQ-0227: centre the part that fills most of the window, when it fits and nothing suspends it. */
  function centre(): void {
    if (reduced || locked || glide !== null) return;
    if (port.activeElementInInquiry() || pressedInInquiry || inquiryBusy()) return;
    const y = port.scrollY();
    const height = port.windowHeight();
    const footer = port.rect('footer');
    if (y >= footer.top + footer.height - height - 1) return; // REQ-0225: the footer stays in view at the end
    let best: SectionId | 'footer' | null = null;
    let bestShare = 0;
    for (const part of PARTS) {
      const rect = port.rect(part);
      const share = Math.min(rect.top + rect.height, y + height) - Math.max(rect.top, y);
      if (share > bestShare) {
        best = part;
        bestShare = share; // strictly greater: the earlier part wins a tie (D21)
      }
    }
    if (best === null || !CENTRED.has(best)) return;
    const rect = port.rect(best);
    if (rect.height > height) return; // a section taller than the window stays where the visitor left it
    const top = rect.top - (height - rect.height) / 2;
    if (Math.abs(top - y) >= 1) moveTo(top, 'smooth');
  }

  function onScroll(): void {
    notify();
    if (port.now() < ownUntil) return; // the page's own scroll is not the visitor's
    clearTimeout(stopTimer);
    stopTimer = setTimeout(centre, STOP_MS);
  }

  function go(section: SectionId, behavior: 'smooth' | 'instant'): void {
    if (glide !== null) {
      clearTimeout(glide.timer);
      port.cancelFrame(glide.frame);
      glide = null;
    }
    moveTo(section === 'inicio' ? 0 : port.rect(section).top, behavior);
    port.focusSection(section);
  }

  /** Threat capture T: the fragment is looked up in a fixed table of four. */
  function fromAddress(hash: string): void {
    const section = FRAGMENTS.get(hash);
    if (section !== undefined) go(section, 'instant');
  }

  return {
    attach(options) {
      if (attached) return;
      attached = true;
      reduced = options.reducedMotion;
      inquiryBusy = options.inquiryBusy;
      port.setScrollRestoration('manual'); // a load without a fragment opens on panel 1 (REQ-0213)
      detach.push(
        port.onWheel(onWheel),
        port.onTouch(onTouch),
        port.onScroll(onScroll),
        port.onClick((event) => {
          pressedInInquiry = event.insideInquiry;
        }),
        port.onHashChange(fromAddress),
      );
      fromAddress(port.hash());
    },

    request(request) {
      switch (request.kind) {
        case 'go':
          go(request.section, reduced ? 'instant' : 'smooth');
          return;
        case 'lock':
          locked = true;
          port.setRootOverflow('hidden');
          return;
        case 'unlock':
          locked = false;
          port.setRootOverflow('');
          return;
      }
    },

    setReducedMotion(value) {
      reduced = value;
      if (value) endGlide(); // REQ-0230: a glide running when the preference turns on jumps to its end
    },

    getProgress: progress,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose() {
      detach.splice(0).forEach((stop) => stop());
      clearTimeout(stopTimer);
      if (glide !== null) {
        clearTimeout(glide.timer);
        port.cancelFrame(glide.frame);
        glide = null;
      }
      if (locked) port.setRootOverflow('');
      locked = false;
      attached = false;
    },
  };
}
