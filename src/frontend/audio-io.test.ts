// @unit[audio-io]
// Unit tests of audio-io (docs/design/frontend.md), written before the code.
// Requirements: REQ-0084, REQ-0085 (denied or missing microphone), REQ-0091, REQ-0109, REQ-0156
// (stop releases tracks, playback and both contexts at once; later audio is dropped), D11 (100 ms
// chunks). Ranges: capture 16000 Hz, chunk 1600 samples, playback 24000 Hz.
// Interface voice-channel leaves the product: only microphone audio leaves (outbound-calls).
//
// Assumptions: the browser's audio devices are a port (getUserMedia, AudioContext and the
// downsampling AudioWorklet node) replaced by doubles, since no DOM or audio stack runs here; the
// worklet posts Float32Array frames already at 16000 Hz mono, and audio-io re-chunks them to 1600
// samples of PCM16 little-endian, base64; NotAllowedError and SecurityError are a denial, any other
// failure an unavailable microphone; conversion is s < 0 ? s * 32768 : s * 32767, clamped to -1..1.
import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createAudioIo, createPcm16Chunker, type AudioBrowser, type MediaStreamLike } from './audio-io';

type Mock = ReturnType<typeof vi.fn>;

interface SourceDouble {
  buffer: unknown;
  connect: Mock;
  start: Mock;
  stop: Mock;
}

interface WorkletDouble {
  port: { onmessage: ((event: { data: Float32Array }) => void) | null };
  connect: Mock;
  disconnect: Mock;
}

function int16s(chunk: string): number[] {
  const bytes = Buffer.from(chunk, 'base64');
  return Array.from({ length: bytes.length / 2 }, (_value, index) => bytes.readInt16LE(index * 2));
}

function pcm16Base64(samples: number[]): string {
  const bytes = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, index) => bytes.writeInt16LE(sample, index * 2));
  return bytes.toString('base64');
}

function contextDouble(sampleRate?: number) {
  const sources: SourceDouble[] = [];
  const buffers: { length: number; sampleRate: number; data: Float32Array }[] = [];
  return {
    sampleRate,
    currentTime: 0,
    destination: {},
    audioWorklet: { addModule: vi.fn(async () => undefined) },
    createBuffer: vi.fn((_channels: number, length: number, rate: number) => {
      const buffer = {
        length,
        sampleRate: rate,
        data: new Float32Array(length),
        getChannelData: () => buffer.data,
      };
      buffers.push(buffer);
      return buffer;
    }),
    createBufferSource: vi.fn(() => {
      const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    }),
    createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    close: vi.fn(async () => undefined),
    sources,
    buffers,
  };
}

function harness(options: { getUserMedia?: () => Promise<MediaStreamLike> } = {}) {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const contexts: ReturnType<typeof contextDouble>[] = [];
  const worklets: WorkletDouble[] = [];
  const browser = {
    getUserMedia: vi.fn(options.getUserMedia ?? (async () => ({ getTracks: () => tracks }))),
    createAudioContext: vi.fn((contextOptions?: { sampleRate?: number }) => {
      const context = contextDouble(contextOptions?.sampleRate);
      contexts.push(context);
      return context;
    }),
    createWorkletNode: vi.fn(() => {
      const node: WorkletDouble = { port: { onmessage: null }, connect: vi.fn(), disconnect: vi.fn() };
      worklets.push(node);
      return node;
    }),
  };
  const chunks: string[] = [];
  const audio = createAudioIo(browser as unknown as AudioBrowser, (chunk) => chunks.push(chunk));
  const postFromWorklet = (samples: Float32Array) => {
    for (const node of worklets) node.port.onmessage?.({ data: samples });
  };
  const sources = () => contexts.flatMap((context) => context.sources);
  return { audio, browser, tracks, contexts, chunks, postFromWorklet, sources };
}

const denial = (name: string) => async () => Promise.reject(new DOMException('no', name));

describe('audio-io — microphone permission (REQ-0084, REQ-0085)', () => {
  // @unit[audio-io]
  it('asks the browser for audio only and reports the microphone open', async () => {
    const { audio, browser } = harness();
    const microphone = await audio.openMicrophone();
    expect([microphone, browser.getUserMedia.mock.calls]).toEqual([{ kind: 'open' }, [[{ audio: true }]]]);
  });

  // @unit[audio-io]
  it.each(['NotAllowedError', 'SecurityError'])('reports a %s as denied', async (name) => {
    const { audio } = harness({ getUserMedia: denial(name) });
    expect(await audio.openMicrophone()).toEqual({ kind: 'denied' });
  });

  // @unit[audio-io]
  it.each(['NotFoundError', 'NotReadableError', 'OverconstrainedError', 'AbortError'])(
    'reports a %s as unavailable',
    async (name) => {
      const { audio } = harness({ getUserMedia: denial(name) });
      expect(await audio.openMicrophone()).toEqual({ kind: 'unavailable' });
    },
  );

  // @unit[audio-io]
  it('reports a microphone that cannot be opened at all as unavailable, without throwing', async () => {
    const failing = async () => Promise.reject(new TypeError('getUserMedia is not a function'));
    const { audio } = harness({ getUserMedia: failing });
    expect(await audio.openMicrophone()).toEqual({ kind: 'unavailable' });
  });
});

describe('audio-io — microphone chunks (capture 16000 Hz, chunk length 1600..1600 samples)', () => {
  // @unit[audio-io] @security[outbound-calls]
  it('emits one 1600-sample chunk (100 ms at 16000 Hz) once the worklet has posted 1600 samples', async () => {
    const { audio, chunks, postFromWorklet } = harness();
    await audio.openMicrophone();
    postFromWorklet(new Float32Array(1600));
    expect(chunks.map((chunk) => int16s(chunk).length)).toEqual([1600]);
  });

  // @unit[audio-io]
  it('loads the downsampling worklet into the capture context', async () => {
    const { audio, contexts, browser } = harness();
    await audio.openMicrophone();
    const loaded = contexts.some((context) => context.audioWorklet.addModule.mock.calls.length === 1);
    expect([loaded, browser.createWorkletNode.mock.calls.length]).toEqual([true, 1]);
  });

  // @unit[audio-io] @security[outbound-calls]
  it('drops every microphone chunk after stop (REQ-0109)', async () => {
    const { audio, chunks, postFromWorklet } = harness();
    await audio.openMicrophone();
    postFromWorklet(new Float32Array(1600));
    audio.stop();
    postFromWorklet(new Float32Array(1600));
    expect(chunks.length).toBe(1);
  });
});

describe('audio-io — PCM16 chunker', () => {
  // @unit[audio-io]
  it('emits nothing for 1599 samples, just below one chunk', () => {
    const chunks: string[] = [];
    createPcm16Chunker((chunk) => chunks.push(chunk)).push(new Float32Array(1599));
    expect(chunks).toEqual([]);
  });

  // @unit[audio-io]
  it('emits exactly one chunk of 1600 samples (3200 bytes) at 1600 samples', () => {
    const chunks: string[] = [];
    const chunker = createPcm16Chunker((chunk) => chunks.push(chunk));
    chunker.push(new Float32Array(1599));
    chunker.push(new Float32Array(1));
    expect(chunks.map((chunk) => Buffer.from(chunk, 'base64').length)).toEqual([3200]);
  });

  // @unit[audio-io]
  it('keeps the samples beyond a chunk for the next one: 1601 then 1599 give two chunks', () => {
    const chunks: string[] = [];
    const chunker = createPcm16Chunker((chunk) => chunks.push(chunk));
    chunker.push(new Float32Array(1601));
    const afterFirst = chunks.length;
    chunker.push(new Float32Array(1599));
    const whole = chunks.every((chunk) => int16s(chunk).length === 1600);
    expect([afterFirst, chunks.length, whole]).toEqual([1, 2, true]);
  });

  // @unit[audio-io]
  it('splits 3200 samples into two chunks of 1600', () => {
    const chunks: string[] = [];
    createPcm16Chunker((chunk) => chunks.push(chunk)).push(new Float32Array(3200));
    expect(chunks.map((chunk) => int16s(chunk).length)).toEqual([1600, 1600]);
  });

  // @unit[audio-io]
  it('encodes samples as PCM16 little-endian: 0, 1 and -1 at their limits, beyond them clamped', () => {
    const chunks: string[] = [];
    const samples = new Float32Array(1600);
    samples.set([0, 1, -1, 1.5, -1.5]);
    createPcm16Chunker((chunk) => chunks.push(chunk)).push(samples);
    expect(int16s(chunks[0] ?? '').slice(0, 5)).toEqual([0, 32767, -32768, 32767, -32768]);
  });

  // @unit[audio-io]
  it('keeps the order of the samples across pushes', () => {
    const chunks: string[] = [];
    const chunker = createPcm16Chunker((chunk) => chunks.push(chunk));
    const first = new Float32Array(1000).fill(1);
    const second = new Float32Array(600).fill(-1);
    chunker.push(first);
    chunker.push(second);
    const values = int16s(chunks[0] ?? '');
    expect([values[999], values[1000], values.length]).toEqual([32767, -32768, 1600]);
  });
});

describe('audio-io — playback (playback sample rate 24000..24000 Hz)', () => {
  // @unit[audio-io]
  it('creates the buffer of a chunk at 24000 Hz with one channel and its sample count', () => {
    const { audio, contexts } = harness();
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    const calls = contexts.flatMap((context) => context.createBuffer.mock.calls);
    expect(calls).toEqual([[1, 2400, 24000]]);
  });

  /** Just outside the range: the input rate is fixed, never resampled as 16000 or 48000. */
  // @unit[audio-io]
  it('never creates a playback buffer at 16000 or 48000 Hz', () => {
    const { audio, contexts } = harness();
    audio.play(pcm16Base64(new Array(240).fill(0)));
    const rates = contexts.flatMap((context) => context.buffers.map((buffer) => buffer.sampleRate));
    expect(rates).toEqual([24000]);
  });

  // @unit[audio-io]
  it('decodes PCM16 into the buffer: 16384 is 0.5, -32768 is -1', () => {
    const { audio, contexts } = harness();
    audio.play(pcm16Base64([16384, -32768, 0]));
    const data = contexts.flatMap((context) => context.buffers)[0]?.data;
    expect(Array.from(data ?? [])).toEqual([0.5, -1, 0]);
  });

  // @unit[audio-io]
  it('queues chunks back to back: the second starts when the first ends (2400 samples = 0.1 s)', () => {
    const { audio, sources } = harness();
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    const starts = sources().map((source) => Number(source.start.mock.calls[0]?.[0] ?? Number.NaN));
    expect([starts.length, Math.round(((starts[1] ?? 0) - (starts[0] ?? 0)) * 1000)]).toEqual([2, 100]);
  });

  // @unit[audio-io]
  it("flush stops every queued node, for Gemini's interrupted", () => {
    const { audio, sources } = harness();
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    audio.flush();
    expect(sources().map((source) => source.stop.mock.calls.length)).toEqual([1, 1]);
  });
});

describe('audio-io — stop releases everything at once (REQ-0091, REQ-0109, REQ-0156)', () => {
  // @unit[audio-io]
  it('stops every microphone track', async () => {
    const { audio, tracks } = harness();
    await audio.openMicrophone();
    audio.stop();
    expect(tracks.map((track) => track.stop.mock.calls.length)).toEqual([1, 1]);
  });

  // @unit[audio-io]
  it('stops every playing node (REQ-0156 happy)', () => {
    const { audio, sources } = harness();
    audio.play(pcm16Base64(new Array(2400).fill(0)));
    audio.stop();
    expect(sources().map((source) => source.stop.mock.calls.length)).toEqual([1]);
  });

  // @unit[audio-io]
  it('closes both audio contexts, capture and playback', async () => {
    const { audio, contexts } = harness();
    await audio.openMicrophone();
    audio.play(pcm16Base64(new Array(240).fill(0)));
    audio.stop();
    const closed = contexts.every((context) => context.close.mock.calls.length === 1);
    expect([contexts.length, closed]).toEqual([2, true]);
  });

  // @unit[audio-io]
  it('drops a late assistant chunk after stop, without playing it (REQ-0156 error)', () => {
    const { audio, sources } = harness();
    audio.play(pcm16Base64(new Array(240).fill(0)));
    audio.stop();
    audio.play(pcm16Base64(new Array(240).fill(0)));
    expect(sources().length).toBe(1);
  });

  /** Partial resources: stop releases what exists, even when the microphone was never opened. */
  // @unit[audio-io]
  it('stops without failing when only playback exists, and still closes it (REQ-0109 error)', () => {
    const { audio, contexts } = harness();
    audio.play(pcm16Base64(new Array(240).fill(0)));
    audio.stop();
    const closed = contexts.every((context) => context.close.mock.calls.length === 1);
    expect([contexts.length > 0, closed]).toEqual([true, true]);
  });

  // @unit[audio-io]
  it('stops the tracks of a microphone granted after stop was called, so nothing stays open', async () => {
    let grant: (stream: MediaStreamLike) => void = () => undefined;
    const tracks = [{ stop: vi.fn() }];
    const pending = () => new Promise<MediaStreamLike>((resolve) => (grant = resolve));
    const { audio } = harness({ getUserMedia: pending });
    const opening = audio.openMicrophone();
    audio.stop();
    grant({ getTracks: () => tracks });
    await opening;
    expect(tracks[0]?.stop.mock.calls.length).toBe(1);
  });
});
