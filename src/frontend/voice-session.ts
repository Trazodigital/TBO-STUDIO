// @unit[voice-session]
// Stub of voice-session (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { AudioIo } from './audio-io';
import type { JourneyEvent, JourneyState } from './journey-reducer';
import type { LiveChannel, LiveEvent } from './live-channel';

export interface VoiceSessionDeps {
  readonly getState: () => JourneyState;
  readonly dispatch: (event: JourneyEvent) => void;
  /** react-dom flushSync: renders a dispatch before the code goes on. */
  readonly flushSync: (render: () => void) => void;
  readonly fetch: typeof fetch;
  /** audio-io for this activation; its chunks go to onChunk. */
  readonly openAudio: (onChunk: (chunk: string) => void) => AudioIo;
  /** live-channel for this activation. */
  readonly connect: (credential: string, signal: AbortSignal, onEvent: (event: LiveEvent) => void) => Promise<LiveChannel>;
}

export interface VoiceSession {
  /** Runs the start of generation g, already in voice-starting; generation 1..2^53-1. */
  start(generation: number): Promise<void>;
  /** Closes the session on the visitor's or the review's request; idempotent. */
  close(cause: 'visitor' | 'review'): void;
  /** The visitor's answer to the pending confirmation. */
  decide(choice: 'accept' | 'keep'): void;
}

export function createVoiceSession(_deps: VoiceSessionDeps): VoiceSession {
  return null as unknown as VoiceSession;
}
