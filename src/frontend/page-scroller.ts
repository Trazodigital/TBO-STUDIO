// @unit[page-scroller]
// Stub: the signature of the detailed design (docs/design/frontend.md, "Page and presentation") and a
// default return, nothing else. The coder replaces it.
import type { SectionId } from './landing-page';

export interface SectionRect {
  /** Distance from the top of the document, whatever the scroll position. */
  top: number;
  height: number;
}

export interface WheelEventLike {
  deltaY: number;
  preventDefault(): void;
}

export interface TouchEventLike {
  phase: 'start' | 'move' | 'end';
  y: number;
  preventDefault(): void;
}

/** The narrow port over the browser's window and document. */
export interface ScrollPort {
  scrollY(): number;
  windowHeight(): number;
  rect(id: SectionId | 'footer'): SectionRect;
  scrollTo(top: number, behavior: 'smooth' | 'instant'): void;
  onWheel(handler: (event: WheelEventLike) => void): () => void;
  onTouch(handler: (event: TouchEventLike) => void): () => void;
  onScroll(handler: () => void): () => void;
  onClick(handler: (event: { insideInquiry: boolean }) => void): () => void;
  onHashChange(handler: (hash: string) => void): () => void;
  hash(): string;
  setRootOverflow(value: 'hidden' | ''): void;
  setScrollRestoration(value: 'manual'): void;
  activeElementInInquiry(): boolean;
  focusSection(id: SectionId): void;
  now(): number;
  requestFrame(callback: (time: number) => void): number;
  cancelFrame(handle: number): void;
}

export type ScrollRequest = { kind: 'go'; section: SectionId } | { kind: 'lock' } | { kind: 'unlock' };

export interface PageScroller {
  attach(options: { reducedMotion: boolean; inquiryBusy: () => boolean }): void;
  request(request: ScrollRequest): void;
  setReducedMotion(reduced: boolean): void;
  getProgress(): number;
  subscribe(listener: (progress: number) => void): () => void;
  dispose(): void;
}

export const createPageScroller: (deps: { port: ScrollPort }) => PageScroller = () => ({
  attach: () => undefined,
  request: () => undefined,
  setReducedMotion: () => undefined,
  getProgress: () => 0,
  subscribe: () => () => undefined,
  dispose: () => undefined,
});
