// @unit[landing-page] @sdoc[REQ-0208] @sdoc[REQ-0209] @sdoc[REQ-0210] @sdoc[REQ-0211] @sdoc[REQ-0214] @sdoc[REQ-0217]
// @sdoc[REQ-0227] @sdoc[REQ-0228] @sdoc[REQ-0229] @sdoc[REQ-0230] @sdoc[REQ-0231] @sdoc[REQ-0233] @sdoc[REQ-0234]
// @sdoc[REQ-0241] @sdoc[REQ-0242] @sdoc[REQ-0243] @sdoc[REQ-0244] @sdoc[REQ-0245] @sdoc[REQ-0260] @sdoc[REQ-0266]
// @sdoc[REQ-0267]
// Composes the single page in its approved order around the inquiry, holds the presentation's view state and
// records the presentation flow, without ever touching the inquiry's state (docs/design/frontend.md, landing-page).
//
// Assumptions (coder): the controller also exposes the capture controller it was created with (`capture`), since
// LandingPage receives only the landing controller and must hand the inquiry its own; the view state is replaced,
// never mutated, so `getState` is stable between changes (useSyncExternalStore); the year is read from `now()` once,
// at creation (D27); the sections are focusable (`tabIndex={-1}`) so page-scroller can move the focus to the one
// it went to (ADR-0018).
import { useSyncExternalStore, type ReactElement } from 'react';
import { AdvantagesSection } from './advantages-section';
import { BackgroundVideo, type VideoOutcome } from './background-video';
import { CaptureApp, type CaptureController } from './capture-app';
import { FaqAccordion } from './faq-accordion';
import type { OutcomeCode, TelemetryFlow, TelemetryPhase } from './flow-telemetry';
import { narrativeLook, NarrativePanels } from './narrative-panels';
import type { PageScroller } from './page-scroller';
import { SiteFooter } from './site-footer';
import { SiteNavigation } from './site-navigation';

export type SectionId = 'inicio' | 'captura' | 'ventajas' | 'preguntas';

export type NavAction = { type: 'go'; section: SectionId } | { type: 'menu-open' } | { type: 'menu-close' };

/** REQ-0234: the four section anchors of the page, in its order. */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the anchors with LandingPage
export const SECTION_IDS: readonly SectionId[] = ['inicio', 'captura', 'ventajas', 'preguntas'];

export interface MediaQueryListLike {
  matches: boolean;
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
}

export interface LandingPageDeps {
  capture: CaptureController;
  telemetry: { record(flow: TelemetryFlow, phase: TelemetryPhase, outcome?: OutcomeCode, attemptKey?: string): void };
  scroller: PageScroller;
  matchMedia: (query: string) => MediaQueryListLike;
  now: () => number;
}

export interface LandingViewState {
  menuOpen: boolean;
  reducedMotion: boolean;
  panelProgress: number;
  year: number;
}

export interface LandingPageController {
  /** The inquiry's controller: the page renders capture-app with it and never calls its `act` or `dispatch`. */
  readonly capture: CaptureController;
  getState(): LandingViewState;
  subscribe(listener: () => void): () => void;
  act(action: NavAction): void;
  reportVideo(outcome: VideoOutcome): void;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the controller with LandingPage
export function createLandingPage(deps: LandingPageDeps): LandingPageController {
  const { capture, telemetry, scroller } = deps;
  const listeners = new Set<() => void>();
  /** The presentacion attempt: open from creation until the first video outcome (ADR-0020). */
  let attemptOpen = false;

  /** REQ-0267: a call in try/catch, never awaited; only the flow and the code travel (REQ-0266). */
  const record = (phase: TelemetryPhase, outcome?: OutcomeCode) => {
    try {
      let sent: unknown;
      if (outcome === undefined) sent = telemetry.record('presentacion', phase);
      else sent = telemetry.record('presentacion', phase, outcome);
      if (sent instanceof Promise) sent.catch(() => undefined);
    } catch {
      // A failing sink changes nothing of the page.
    }
  };

  // Before anything is rendered or can be typed (REQ-0260).
  record('start');
  attemptOpen = true;

  const media = deps.matchMedia(REDUCED_MOTION_QUERY);
  const closeAttempt = (phase: 'end' | 'error', outcome?: OutcomeCode) => {
    if (!attemptOpen) return; // a later outcome finds the attempt closed: 1 or 2 events per load
    attemptOpen = false;
    record(phase, outcome);
  };
  // With reduced motion at load the video is held paused on purpose: the attempt ends at once (REQ-0228, D24).
  if (media.matches) closeAttempt('end');

  scroller.attach({ reducedMotion: media.matches, inquiryBusy: () => capture.isBusy() });

  let state: LandingViewState = {
    menuOpen: false,
    reducedMotion: media.matches,
    panelProgress: scroller.getProgress(),
    year: new Date(deps.now()).getFullYear(),
  };
  const update = (change: Partial<LandingViewState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };

  scroller.subscribe((progress) => {
    if (progress !== state.panelProgress) update({ panelProgress: progress });
  });
  media.addEventListener('change', (event) => {
    scroller.setReducedMotion(event.matches); // a change re-renders without remounting the inquiry (REQ-0230)
    update({ reducedMotion: event.matches });
  });

  return {
    capture,
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    act(action) {
      switch (action.type) {
        case 'menu-open':
          if (state.menuOpen) return;
          update({ menuOpen: true });
          scroller.request({ kind: 'lock' });
          return;
        case 'menu-close':
          if (!state.menuOpen) return;
          update({ menuOpen: false });
          scroller.request({ kind: 'unlock' });
          return;
        case 'go':
          // REQ-0243: from the menu, close it and unlock first, then move.
          if (state.menuOpen) {
            update({ menuOpen: false });
            scroller.request({ kind: 'unlock' });
          }
          scroller.request({ kind: 'go', section: action.section });
          return;
      }
    },

    reportVideo(outcome) {
      if (outcome.kind === 'playing') closeAttempt('end');
      else closeAttempt('error', outcome.code);
    },
  };
}

/** The accent-free system stack of REQ-0233: no font is downloaded. */
const FONT_STACK = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export function LandingPage({ controller }: { controller: LandingPageController }): ReactElement {
  const view = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const { menuOpen, panelProgress, year } = view;
  const still = view.reducedMotion;
  const progress = Math.min(1, Math.max(0, panelProgress));
  const section = 'relative z-10 outline-none';
  return (
    // REQ-0231, REQ-0233: the page's own background, text colour and system fonts, set on the page itself so the
    // page never waits for the video (REQ-0213, REQ-0217).
    <main className="min-h-screen" style={{ backgroundColor: '#0D1722', color: '#EAF1F5', fontFamily: FONT_STACK }}>
      <BackgroundVideo
        still={still}
        look={narrativeLook(progress, still).videoLook}
        onOutcome={controller.reportVideo}
      />
      <section id="inicio" tabIndex={-1} className="relative z-30 z-10 outline-none" style={{ zIndex: 30 }}>
        <SiteNavigation menuOpen={menuOpen} still={still} onAction={controller.act} />
        <NarrativePanels progress={progress} still={still} onAction={controller.act} />
      </section>
      <section id="captura" tabIndex={-1} className="relative z-20 z-10 px-4 py-20 outline-none" style={{ zIndex: 20 }}>
        <CaptureApp controller={controller.capture} still={still} />
      </section>
      <section id="ventajas" tabIndex={-1} className={section}>
        <AdvantagesSection still={still} />
      </section>
      <section id="preguntas" tabIndex={-1} className={section}>
        <FaqAccordion still={still} />
      </section>
      <SiteFooter year={year} onAction={controller.act} />
    </main>
  );
}
