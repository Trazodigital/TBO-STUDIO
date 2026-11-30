// @unit[audio-io]
// Stub of audio-io (docs/design/frontend.md): the unit's signature and default returns, nothing else.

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

export function createPcm16Chunker(_onChunk: (chunk: string) => void): Pcm16Chunker {
  return null as unknown as Pcm16Chunker;
}

export function createAudioIo(_browser: AudioBrowser, _onChunk: (chunk: string) => void): AudioIo {
  return null as unknown as AudioIo;
}
