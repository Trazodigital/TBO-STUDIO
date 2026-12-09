// Composition root of frontend (architecture composition_root src.main): it only creates the
// concrete browser implementations and wires them into capture-app, page-scroller and landing-page
// (docs/design/frontend.md).
// VITE_FARO_URL is read here, at build time, and is public by design (docs/configuration.md).
import { GoogleGenAI } from '@google/genai';
import { initializeFaro } from '@grafana/faro-web-sdk';
import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  createAudioIo,
  type AudioBrowser,
  type AudioContextLike,
  type MediaStreamLike,
  type WorkletNodeLike,
} from './frontend/audio-io';
import { createCaptureController } from './frontend/capture-app';
import { createFlowTelemetry, type FaroLike } from './frontend/flow-telemetry';
import { createLandingPage, LandingPage, type SectionId } from './frontend/landing-page';
import { createLeadClient } from './frontend/lead-client';
import { connectLiveChannel, type GenAiClientLike } from './frontend/live-channel';
import { createPageScroller, type ScrollPort } from './frontend/page-scroller';
import { createVoiceSession } from './frontend/voice-session';
import './index.css';

declare global {
  interface ImportMetaEnv {
    readonly VITE_FARO_URL?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const browserAudio: AudioBrowser = {
  getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints) as Promise<MediaStreamLike>,
  createAudioContext: (options) => new AudioContext(options) as unknown as AudioContextLike,
  createWorkletNode: (context, processorName) =>
    new AudioWorkletNode(context as unknown as AudioContext, processorName) as unknown as WorkletNodeLike,
};

const telemetry = createFlowTelemetry({
  faroUrl: import.meta.env.VITE_FARO_URL,
  initializeFaro: (config) =>
    initializeFaro(config as unknown as Parameters<typeof initializeFaro>[0]) as unknown as FaroLike,
  randomUUID: () => crypto.randomUUID(),
});

const leadClient = createLeadClient({
  fetch: (input, init) => fetch(input, init),
  timeoutSignal: (milliseconds) => AbortSignal.timeout(milliseconds),
  now: () => performance.now(),
});

const controller = createCaptureController({
  leadClient,
  telemetry,
  createVoiceSession: (ports) =>
    createVoiceSession({
      ...ports,
      flushSync: (render) => flushSync(render),
      fetch: (input, init) => fetch(input, init),
      openAudio: (onChunk) => createAudioIo(browserAudio, onChunk),
      connect: (credential, signal, onEvent) =>
        connectLiveChannel({
          credential,
          signal,
          onEvent,
          createClient: (options) => new GoogleGenAI(options) as unknown as GenAiClientLike,
        }),
    }),
});

/** The element of a part of the page: a section by its id, or the footer. */
const partElement = (id: SectionId | 'footer') =>
  id === 'footer' ? document.querySelector('footer') : document.getElementById(id);

/** The narrow port page-scroller has over the browser's window and document. */
const browserScroll: ScrollPort = {
  scrollY: () => window.scrollY,
  windowHeight: () => window.innerHeight,
  rect: (id) => {
    const rect = partElement(id)?.getBoundingClientRect();
    return rect ? { top: rect.top + window.scrollY, height: rect.height } : { top: 0, height: 0 };
  },
  scrollTo: (top, behavior) => window.scrollTo({ top, behavior }),
  onWheel: (handler) => {
    window.addEventListener('wheel', handler, { passive: false });
    return () => window.removeEventListener('wheel', handler);
  },
  onTouch: (handler) => {
    const touch = (phase: 'start' | 'move' | 'end') => (event: TouchEvent) =>
      handler({
        phase,
        y: (event.touches[0] ?? event.changedTouches[0])?.clientY ?? 0,
        preventDefault: () => event.preventDefault(),
      });
    const start = touch('start');
    const move = touch('move');
    const end = touch('end');
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end, { passive: true });
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
    };
  },
  onScroll: (handler) => {
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  },
  onClick: (handler) => {
    const listener = (event: MouseEvent) =>
      handler({ insideInquiry: event.target instanceof Element && event.target.closest('#captura') !== null });
    document.addEventListener('click', listener);
    return () => document.removeEventListener('click', listener);
  },
  onHashChange: (handler) => {
    const listener = () => handler(window.location.hash);
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  },
  hash: () => window.location.hash,
  setRootOverflow: (value) => {
    document.documentElement.style.overflow = value;
  },
  setScrollRestoration: (value) => {
    history.scrollRestoration = value;
  },
  activeElementInInquiry: () => document.getElementById('captura')?.contains(document.activeElement) ?? false,
  focusSection: (id) => document.getElementById(id)?.focus({ preventScroll: true }),
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
};

const landing = createLandingPage({
  capture: controller,
  telemetry,
  scroller: createPageScroller({ port: browserScroll }),
  matchMedia: (query) => window.matchMedia(query),
  now: () => Date.now(),
});

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <LandingPage controller={landing} />
    </StrictMode>,
  );
}
