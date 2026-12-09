// @unit[faq-accordion]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { ReactElement } from 'react';

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [];

/** The open question after `pressed` (0..5) is pressed with `open` open; outside 0..5 is refused with a RangeError. */
export const nextOpenQuestion: (open: number | null, pressed: number) => number | null = () => null;

export const FaqAccordion: (props: { still: boolean }) => ReactElement | null = () => null;
