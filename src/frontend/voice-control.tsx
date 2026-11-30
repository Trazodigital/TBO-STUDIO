// @unit[voice-control]
// Stub of voice-control (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { ReactElement } from 'react';
import type { JourneyState, VisitorAction } from './journey-reducer';

export interface VoiceControlProps {
  readonly state: JourneyState;
  readonly onAction: (action: VisitorAction) => void;
}

export function VoiceControl(_props: VoiceControlProps): ReactElement | null {
  return null;
}
