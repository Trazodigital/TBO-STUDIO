// @unit[token-request-guard]
// Unit tests of token-request-guard (docs/design/token-issuer.md), written before the code.
// Interface token-request (frontend -> token-issuer) crosses the trust boundary:
// template input-validation. Threat token-request T: only an empty, size-bounded POST.
import { describe, expect, it, vi } from 'vitest';
import { guardTokenRequest } from './token-request-guard';

/** A body double whose reader records every read and the cancel. */
function scriptedBody(chunks: Uint8Array[]) {
  const queue = [...chunks];
  const reader = {
    read: vi.fn(async () => {
      const value = queue.shift();
      return value === undefined ? { done: true as const, value: undefined } : { done: false as const, value };
    }),
    cancel: vi.fn(async () => undefined),
    releaseLock: vi.fn(),
    closed: Promise.resolve(undefined),
  };
  const body = { getReader: vi.fn(() => reader) } as unknown as ReadableStream<Uint8Array>;
  return { body, reader };
}

function emptyStream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close();
    },
  });
}

describe('token-request-guard — method', () => {
  // @unit[token-request-guard] @security[input-validation]
  it.each(['GET', 'OPTIONS', 'PUT', 'DELETE', 'HEAD'])('refuses %s as method_not_allowed', async (method) => {
    const result = await guardTokenRequest({ method, declaredBodyLength: null, body: null });
    expect(result.verdict).toBe('method_not_allowed');
  });

  // @unit[token-request-guard] @security[input-validation]
  it('checks the method before the body: a GET with a body is method_not_allowed and the body is never read', async () => {
    const { body } = scriptedBody([new Uint8Array(10)]);
    const result = await guardTokenRequest({ method: 'GET', declaredBodyLength: 10, body });
    expect(result).toEqual({ verdict: 'method_not_allowed', bodyBytesRead: 0 });
  });
});

describe('token-request-guard — declared body length (range 0..0 bytes)', () => {
  // @unit[token-request-guard]
  it('accepts a POST with no Content-Length and no body', async () => {
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body: null });
    expect(result).toEqual({ verdict: 'accepted', bodyBytesRead: 0 });
  });

  // @unit[token-request-guard]
  it('accepts a POST at the only allowed declared length, 0 bytes (min = max)', async () => {
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: 0, body: null });
    expect(result).toEqual({ verdict: 'accepted', bodyBytesRead: 0 });
  });

  // @unit[token-request-guard] @security[input-validation]
  it('refuses a declared length just above the range, 1 byte, without reading the body', async () => {
    const { body } = scriptedBody([new Uint8Array(1)]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: 1, body });
    expect(result).toEqual({ verdict: 'body_not_allowed', bodyBytesRead: 0 });
  });

  /** Assumption: a negative declared length is "not exactly 0", so it is refused. */
  // @unit[token-request-guard] @security[input-validation]
  it('refuses a declared length just below the range, -1, as body_not_allowed', async () => {
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: -1, body: null });
    expect(result.verdict).toBe('body_not_allowed');
  });

  /** Assumption: a Content-Length that is not a number reaches the guard as NaN. */
  // @unit[token-request-guard] @security[input-validation]
  it('refuses a declared length that is not a number as body_not_allowed', async () => {
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: Number.NaN, body: null });
    expect(result.verdict).toBe('body_not_allowed');
  });

  // @unit[token-request-guard] @security[input-validation]
  it('refuses an oversized declared length (1 MiB) without reading the body', async () => {
    const { body } = scriptedBody([new Uint8Array(1)]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: 1_048_576, body });
    const getReader = (body as unknown as { getReader: ReturnType<typeof vi.fn> }).getReader;
    expect([result?.verdict, getReader.mock.calls.length]).toEqual(['body_not_allowed', 0]);
  });
});

describe('token-request-guard — body actually received', () => {
  // @unit[token-request-guard]
  it('accepts a POST whose body stream ends with no bytes', async () => {
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body: emptyStream() });
    expect(result).toEqual({ verdict: 'accepted', bodyBytesRead: 0 });
  });

  // @unit[token-request-guard] @security[input-validation]
  it('refuses a body of one byte even when Content-Length says 0', async () => {
    const { body } = scriptedBody([new Uint8Array(1)]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: 0, body });
    expect(result).toEqual({ verdict: 'body_not_allowed', bodyBytesRead: 1 });
  });

  // @unit[token-request-guard] @security[input-validation]
  it('refuses a chunked body sent without Content-Length', async () => {
    const { body } = scriptedBody([new TextEncoder().encode('{"systemInstruction":"x"}')]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body });
    expect(result.verdict).toBe('body_not_allowed');
  });

  // @unit[token-request-guard] @security[input-validation]
  it('reads only the first chunk: read is called once even when more chunks follow', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(16), new Uint8Array(16), new Uint8Array(16)]);
    await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body });
    expect(reader.read).toHaveBeenCalledTimes(1);
  });

  // @unit[token-request-guard] @security[input-validation]
  it('cancels the reader at once after a non-empty first chunk', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(16), new Uint8Array(16)]);
    await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body });
    expect(reader.cancel).toHaveBeenCalledTimes(1);
  });

  // @unit[token-request-guard] @security[input-validation]
  it('reports the bytes of the single chunk read at the assumed maximum, 65536 bytes (D1)', async () => {
    const { body } = scriptedBody([new Uint8Array(65536), new Uint8Array(65536)]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body });
    expect(result).toEqual({ verdict: 'body_not_allowed', bodyBytesRead: 65536 });
  });

  /**
   * Assumption (D1): a first chunk larger than 65536 bytes is still one chunk; it is
   * refused and nothing after it is read, so no body is ever accumulated.
   */
  // @unit[token-request-guard] @security[input-validation]
  it('refuses a first chunk just above 65536 bytes and reads nothing after it', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(65537), new Uint8Array(1)]);
    const result = await guardTokenRequest({ method: 'POST', declaredBodyLength: null, body });
    expect([result.verdict, reader.read.mock.calls.length]).toEqual(['body_not_allowed', 1]);
  });
});
