// @unit[narrative-panels]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';
import type { NavAction } from './landing-page';

export interface VideoLook {
  blurPx: number;
  zoom: number;
  brightness: number;
  saturation: number;
}

export interface NarrativeLook {
  visiblePanel: 0 | 1 | 2;
  mistOpacity: number;
  videoLook: VideoLook;
}

const NO_LOOK: NarrativeLook = {
  visiblePanel: 0,
  mistOpacity: 0,
  videoLook: { blurPx: 0, zoom: 0, brightness: 0, saturation: 0 },
};

/** `progress` is the fraction of the panel track, 0..1; outside it is refused with a RangeError. */
export const narrativeLook: (progress: number, reducedMotion: boolean) => NarrativeLook = () => NO_LOOK;

export const NarrativePanels: (props: {
  progress: number;
  still: boolean;
  onAction: (action: NavAction) => void;
}) => ReactElement | null = () => null;
