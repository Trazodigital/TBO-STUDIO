// @unit[background-video]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';
import type { VideoLook } from './narrative-panels';

export type VideoOutcome = { kind: 'playing' } | { kind: 'failed'; code: 'video_unavailable' | 'autoplay_blocked' };

/** What the driver needs of an HTMLVideoElement. */
export interface VideoElementLike {
  defaultPlaybackRate: number;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: 'playing' | 'error', listener: () => void): void;
  removeEventListener(type: 'playing' | 'error', listener: () => void): void;
}

export interface VideoDriver {
  start(still: boolean): void;
  setStill(still: boolean): void;
  dispose(): void;
}

export const createVideoDriver: (deps: {
  video: VideoElementLike;
  onOutcome: (outcome: VideoOutcome) => void;
}) => VideoDriver = () => ({
  start: () => undefined,
  setStill: () => undefined,
  dispose: () => undefined,
});

export const BackgroundVideo: (props: {
  still: boolean;
  look: VideoLook;
  onOutcome: (outcome: VideoOutcome) => void;
}) => ReactElement | null = () => null;
