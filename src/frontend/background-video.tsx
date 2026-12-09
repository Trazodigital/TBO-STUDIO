// @unit[background-video] @sdoc[REQ-0209] @sdoc[REQ-0211] @sdoc[REQ-0216] @sdoc[REQ-0217] @sdoc[REQ-0228]
// @sdoc[REQ-0230] @sdoc[REQ-0231] @sdoc[REQ-0245] @sdoc[REQ-0260]
// Plays the customer's video muted, in a loop and at 0.34 speed behind the whole page under a dark vignette,
// paused with reduced motion, and reports whether it played or failed (docs/design/frontend.md,
// background-video, ADR-0020). Nothing waits for the outcome: the page shows every text, link and field over
// the plain background whatever happens to the video (REQ-0209, REQ-0217).
//
// Assumptions (coder): the clip is the site's own static file at `/background.mp4`, served from `public/`
// (D28); the file itself is the customer's and is not part of this code (open: it must be copied there,
// at most 3.6 MB); the element is not given `autoPlay`, the driver plays it so a refusal can be reported.
import { useEffect, useRef, type ReactElement } from 'react';
import type { VideoLook } from './narrative-panels';

type VideoFailure = 'video_unavailable' | 'autoplay_blocked';

export type VideoOutcome = { kind: 'playing' } | { kind: 'failed'; code: VideoFailure };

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

/** REQ-0216: the playback rate of every loop. */
const PLAYBACK_RATE = 0.34;
/** D28: the customer's 10 s clip, served by the site itself. */
const VIDEO_SRC = '/background.mp4';
/** REQ-0231: the dark vignette over the video. */
const VIGNETTE = 'radial-gradient(ellipse at center, rgba(13,23,34,0.45) 0%, rgba(8,14,22,0.92) 100%)';

// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the driver with BackgroundVideo
export function createVideoDriver(deps: {
  video: VideoElementLike;
  onOutcome: (outcome: VideoOutcome) => void;
}): VideoDriver {
  const { video, onOutcome } = deps;
  let reported = false;
  let disposed = false;
  let started = false;
  let still = false;

  /** Only the first outcome is reported (ADR-0020): the page records one end or error per load. */
  const report = (outcome: VideoOutcome) => {
    if (reported || disposed) return;
    reported = true;
    onOutcome(outcome);
  };
  const onPlaying = () => report({ kind: 'playing' });
  const onError = () => report({ kind: 'failed', code: 'video_unavailable' });

  function play(): void {
    let attempt: Promise<void>;
    try {
      attempt = Promise.resolve(video.play());
    } catch {
      return;
    }
    attempt.catch((error: unknown) => {
      // A NotAllowedError is a blocked autoplay; an AbortError is what a pause() causes, not a failure.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError') {
        report({ kind: 'failed', code: 'autoplay_blocked' });
      }
    });
  }

  function apply(): void {
    // REQ-0228: with reduced motion the video is held on its first frame.
    if (still) video.pause();
    else play();
  }

  return {
    start(isStill) {
      if (started || disposed) return;
      started = true;
      still = isStill;
      video.defaultPlaybackRate = PLAYBACK_RATE; // each loop starts again at 0.34 (REQ-0216)
      video.playbackRate = PLAYBACK_RATE;
      video.addEventListener('playing', onPlaying);
      video.addEventListener('error', onError);
      apply();
    },

    setStill(isStill) {
      if (!started || disposed || isStill === still) return;
      still = isStill;
      apply(); // REQ-0230: plays or pauses at once, with no reload
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
    },
  };
}

export interface BackgroundVideoProps {
  readonly still: boolean;
  readonly look: VideoLook;
  readonly onOutcome: (outcome: VideoOutcome) => void;
}

export function BackgroundVideo({ still, look, onOutcome }: BackgroundVideoProps): ReactElement {
  const element = useRef<HTMLVideoElement>(null);
  const driver = useRef<VideoDriver | null>(null);
  const latest = useRef({ still, onOutcome });

  useEffect(() => {
    latest.current = { still, onOutcome };
  });

  useEffect(() => {
    const video = element.current;
    if (video === null) return;
    const created = createVideoDriver({
      video,
      onOutcome: (outcome) => latest.current.onOutcome(outcome),
    });
    driver.current = created;
    created.start(latest.current.still);
    return () => {
      created.dispose();
      driver.current = null;
    };
  }, []);

  useEffect(() => {
    driver.current?.setStill(still);
  }, [still]);

  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden" style={{ backgroundColor: '#0D1722' }}>
      <video
        ref={element}
        src={VIDEO_SRC}
        muted
        loop
        playsInline
        preload="auto"
        className="h-full w-full object-cover"
        style={{
          filter: `blur(${look.blurPx}px) brightness(${look.brightness}) saturate(${look.saturation})`,
          transform: `scale(${look.zoom})`,
        }}
      />
      {/* The dark vignette over the video (REQ-0231). */}
      <div className="absolute inset-0" style={{ background: VIGNETTE }} />
    </div>
  );
}
