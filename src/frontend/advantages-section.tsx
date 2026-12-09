// @unit[advantages-section]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';

/** The share of the section in view at which the cards enter, once. */
export const ENTRANCE_THRESHOLD = 0;

/** Whether the cards have entered, given if they already had and the share of the section in view (0..1). */
export const advantagesEntered: (alreadyEntered: boolean, shareInView: number) => boolean = () => false;

export const AdvantagesSection: (props: { still: boolean }) => ReactElement | null = () => null;
