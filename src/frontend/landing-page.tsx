// @unit[landing-page]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';
import type { CaptureController } from './capture-app';
import type { OutcomeCode, TelemetryFlow, TelemetryPhase } from './flow-telemetry';
import type { PageScroller } from './page-scroller';
import type { VideoOutcome } from './background-video';

export type SectionId = 'inicio' | 'captura' | 'ventajas' | 'preguntas';

export type NavAction = { type: 'go'; section: SectionId } | { type: 'menu-open' } | { type: 'menu-close' };

export const SECTION_IDS: readonly SectionId[] = [];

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
  getState(): LandingViewState;
  subscribe(listener: () => void): () => void;
  act(action: NavAction): void;
  reportVideo(outcome: VideoOutcome): void;
}

const IDLE_STATE: LandingViewState = { menuOpen: false, reducedMotion: false, panelProgress: 0, year: 0 };

export const createLandingPage: (deps: LandingPageDeps) => LandingPageController = () => ({
  getState: () => IDLE_STATE,
  subscribe: () => () => undefined,
  act: () => undefined,
  reportVideo: () => undefined,
});

export const LandingPage: (props: { controller: LandingPageController }) => ReactElement | null = () => null;
