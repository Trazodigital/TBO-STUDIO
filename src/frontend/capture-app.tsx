// @unit[capture-app]
// Stub of capture-app (docs/design/frontend.md): the unit's signature and default returns, nothing else.
import type { ReactElement } from 'react';
import type { FlowTelemetry } from './flow-telemetry';
import type { JourneyEvent, JourneyState, VisitorAction } from './journey-reducer';
import type { LeadClient } from './lead-client';
import type { VoiceSession } from './voice-session';

export interface CaptureAppDeps {
  /** One voice-session per activation, wired by the composition root with audio-io and live-channel. */
  readonly createVoiceSession: (ports: { getState: () => JourneyState; dispatch: (event: JourneyEvent) => void }) => VoiceSession;
  readonly leadClient: LeadClient;
  readonly telemetry: FlowTelemetry;
}

/** The store and the container's logic: every event goes through dispatch. */
export interface CaptureController {
  getState(): JourneyState;
  subscribe(listener: () => void): () => void;
  dispatch(event: JourneyEvent): void;
  act(action: VisitorAction): Promise<void>;
}

export function createCaptureController(_deps: CaptureAppDeps): CaptureController {
  return null as unknown as CaptureController;
}

export interface CaptureAppProps {
  readonly controller: CaptureController;
}

export function CaptureApp(_props: CaptureAppProps): ReactElement | null {
  return null;
}
