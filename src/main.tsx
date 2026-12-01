// Composition root of frontend (architecture composition_root src.main): it only creates the
// concrete browser implementations and wires them into capture-app (docs/design/frontend.md).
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
import { CaptureApp, createCaptureController } from './frontend/capture-app';
import { createFlowTelemetry, type FaroLike } from './frontend/flow-telemetry';
import { createLeadClient } from './frontend/lead-client';
import { connectLiveChannel, type GenAiClientLike } from './frontend/live-channel';
import { createVoiceSession } from './frontend/voice-session';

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

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <CaptureApp controller={controller} />
    </StrictMode>,
  );
}
