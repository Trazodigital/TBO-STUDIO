// @unit[audio-io] @sdoc[REQ-0084] @sdoc[REQ-0085] @sdoc[REQ-0091] @sdoc[REQ-0109] @sdoc[REQ-0156]
// Holds the browser's audio devices for one session — the microphone as 16 kHz PCM16 chunks and
// the playback of the assistant's 24 kHz PCM16 audio — and stops both at once
// (docs/design/frontend.md, audio-io).

export type MicrophoneResult = { readonly kind: 'open' } | { readonly kind: 'denied' | 'unavailable' };

export interface MediaTrackLike {
  stop(): void;
}

export interface MediaStreamLike {
  getTracks(): readonly MediaTrackLike[];
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceLike {
  buffer: AudioBufferLike | null;
  onended?: (() => void) | null;
  connect(destination: unknown): void;
  start(when?: number): void;
  stop(): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly audioWorklet: { addModule(url: string): Promise<void> };
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceLike;
  createMediaStreamSource(stream: MediaStreamLike): { connect(node: unknown): void; disconnect(): void };
  close(): Promise<void>;
}

/** The node of the downsampling AudioWorklet; it posts Float32Array frames of 16000 Hz mono samples. */
export interface WorkletNodeLike {
  readonly port: { onmessage: ((event: { data: Float32Array }) => void) | null };
  connect(destination: unknown): void;
  disconnect(): void;
}

/** The browser's audio devices, as audio-io uses them. */
export interface AudioBrowser {
  getUserMedia(constraints: { audio: true }): Promise<MediaStreamLike>;
  createAudioContext(options?: { sampleRate?: number }): AudioContextLike;
  createWorkletNode(context: AudioContextLike, processorName: string): WorkletNodeLike;
}

export interface AudioIo {
  openMicrophone(): Promise<MicrophoneResult>;
  /** Queues one assistant chunk, base64 PCM16 at 24000 Hz. */
  play(chunk: string): void;
  /** Drops the playback queue (Gemini's interrupted). */
  flush(): void;
  /** Stops every track and node and closes both contexts at once. */
  stop(): void;
}

export interface Pcm16Chunker {
  /** Takes 16000 Hz mono samples in -1..1 and emits one base64 PCM16 chunk per 1600 samples. */
  push(samples: Float32Array): void;
}

/** D11 (assumed): 100 ms chunks at 16000 Hz. */
const CHUNK_SAMPLES = 1600;
const PLAYBACK_RATE = 24000;
const PROCESSOR_NAME = 'tbo-pcm16k-downsampler';

/**
 * The AudioWorklet processor: decimates the device's rate to 16000 Hz mono and posts Float32Array
 * frames. Assumption (coder): loaded as a data: URL, so no file outside the TypeScript code is
 * needed; plain decimation, without a low-pass filter, is enough for speech.
 */
const PROCESSOR_SOURCE = `
class Downsampler extends AudioWorkletProcessor {
  constructor() { super(); this.ratio = sampleRate / 16000; this.position = 0; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (input) {
      const frame = [];
      for (; this.position < input.length; this.position += this.ratio) frame.push(input[Math.floor(this.position)]);
      this.position -= input.length;
      if (frame.length > 0) this.port.postMessage(Float32Array.from(frame));
    }
    return true;
  }
}
registerProcessor('${PROCESSOR_NAME}', Downsampler);
`;
const PROCESSOR_URL = `data:text/javascript;charset=utf-8,${encodeURIComponent(PROCESSOR_SOURCE)}`;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** PCM16 little-endian: s < 0 ? s * 32768 : s * 32767, the sample clamped to -1..1 first. */
function encodePcm16(samples: Float32Array): string {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((sample, index) => {
    const s = Math.max(-1, Math.min(1, sample));
    view.setInt16(index * 2, s < 0 ? s * 32768 : s * 32767, true);
  });
  return toBase64(new Uint8Array(view.buffer));
}

function decodePcm16(chunk: string): Float32Array {
  const bytes = fromBase64(chunk);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let index = 0; index < samples.length; index += 1) samples[index] = view.getInt16(index * 2, true) / 32768;
  return samples;
}

export function createPcm16Chunker(onChunk: (chunk: string) => void): Pcm16Chunker {
  const pending = new Float32Array(CHUNK_SAMPLES);
  let filled = 0;
  return {
    push(samples) {
      let offset = 0;
      while (offset < samples.length) {
        const taken = Math.min(CHUNK_SAMPLES - filled, samples.length - offset);
        pending.set(samples.subarray(offset, offset + taken), filled);
        filled += taken;
        offset += taken;
        if (filled === CHUNK_SAMPLES) {
          filled = 0;
          onChunk(encodePcm16(pending));
        }
      }
    },
  };
}

/** NotAllowedError and SecurityError are a denial; any other failure an unavailable microphone. */
const isDenial = (error: unknown) =>
  error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');

const quietly = (release: () => unknown) => {
  try {
    const result = release();
    if (result instanceof Promise) result.catch(() => undefined);
  } catch {
    // Releasing what is already released changes nothing.
  }
};

export function createAudioIo(browser: AudioBrowser, onChunk: (chunk: string) => void): AudioIo {
  let stopped = false;
  let stream: MediaStreamLike | null = null;
  let capture: AudioContextLike | null = null;
  let worklet: WorkletNodeLike | null = null;
  let microphone: ReturnType<AudioContextLike['createMediaStreamSource']> | null = null;
  let playback: AudioContextLike | null = null;
  let playing: AudioBufferSourceLike[] = [];
  let nextStart = 0;
  const chunker = createPcm16Chunker((chunk) => {
    if (!stopped) onChunk(chunk);
  });

  function releaseMicrophone(): void {
    if (worklet) {
      worklet.port.onmessage = null;
      quietly(() => worklet?.disconnect());
    }
    if (microphone) quietly(() => microphone?.disconnect());
    stream?.getTracks().forEach((track) => quietly(() => track.stop()));
    if (capture) quietly(() => capture?.close());
    worklet = null;
    microphone = null;
    stream = null;
    capture = null;
  }

  function stopPlaying(): void {
    playing.forEach((source) => quietly(() => source.stop()));
    playing = [];
    nextStart = 0;
  }

  return {
    async openMicrophone() {
      if (stopped) return { kind: 'unavailable' };
      try {
        stream = await browser.getUserMedia({ audio: true });
      } catch (error) {
        return { kind: isDenial(error) ? 'denied' : 'unavailable' };
      }
      try {
        // A microphone granted after stop is released at once: nothing stays open.
        if (stopped) throw new Error('stopped');
        capture = browser.createAudioContext();
        await capture.audioWorklet.addModule(PROCESSOR_URL);
        if (stopped) throw new Error('stopped');
        worklet = browser.createWorkletNode(capture, PROCESSOR_NAME);
        worklet.port.onmessage = (event) => {
          if (!stopped) chunker.push(event.data);
        };
        microphone = capture.createMediaStreamSource(stream);
        microphone.connect(worklet);
        worklet.connect(capture.destination);
        return { kind: 'open' };
      } catch {
        releaseMicrophone();
        return { kind: 'unavailable' };
      }
    },

    play(chunk) {
      if (stopped) return; // a late assistant chunk is dropped (REQ-0156)
      const samples = decodePcm16(chunk);
      if (samples.length === 0) return;
      playback ??= browser.createAudioContext({ sampleRate: PLAYBACK_RATE });
      const buffer = playback.createBuffer(1, samples.length, PLAYBACK_RATE);
      buffer.getChannelData(0).set(samples);
      const source = playback.createBufferSource();
      source.buffer = buffer;
      source.connect(playback.destination);
      source.onended = () => {
        playing = playing.filter((node) => node !== source);
      };
      // Back to back: each chunk starts when the one before it ends.
      const startAt = Math.max(playback.currentTime, nextStart);
      source.start(startAt);
      nextStart = startAt + samples.length / PLAYBACK_RATE;
      playing.push(source);
    },

    flush() {
      stopPlaying();
    },

    stop() {
      stopped = true;
      releaseMicrophone();
      stopPlaying();
      if (playback) quietly(() => playback?.close());
      playback = null;
    },
  };
}
