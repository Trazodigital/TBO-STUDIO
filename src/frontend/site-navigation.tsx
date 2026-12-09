// @unit[site-navigation]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';
import type { NavAction } from './landing-page';

export interface EntranceTiming {
  delayMs: number;
  durationMs: number;
}

/** The entrance of item `index` (0..5) after mount; an index outside 0..5 is refused with a RangeError. */
export const entranceTiming: (index: number, reducedMotion: boolean) => EntranceTiming = () => ({
  delayMs: 0,
  durationMs: 0,
});

/** The action a key press asks for: Escape closes an open menu, nothing else does anything. */
export const escapeAction: (menuOpen: boolean, key: string) => NavAction | null = () => null;

export const SiteNavigation: (props: {
  menuOpen: boolean;
  still: boolean;
  onAction: (action: NavAction) => void;
}) => ReactElement | null = () => null;
