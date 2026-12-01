// @unit[lead-request-guard]
// Unit tests of lead-request-guard (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0069, REQ-0195, REQ-0200 (invalid payload answered 4xx before any
// webhook call). ADR-0004 (JSON-only, no simple cross-site requests), ADR-0012 (32768 bytes), D1, D10.
// Interface lead-request (frontend -> lead-submitter) crosses the trust boundary:
// template input-validation.
import { describe, expect, it, vi } from 'vitest';
import { guardLeadRequest, type GuardInput } from './lead-request-guard';

const LIMIT = 32768;
const encoder = new TextEncoder();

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
  const getReader = vi.fn(() => reader);
  const body = { getReader } as unknown as ReadableStream<Uint8Array>;
  return { body, reader, getReader };
}

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

/** Valid JSON of exactly `bytes` UTF-8 bytes: {"message":"aaa…"}. */
function jsonOfBytes(bytes: number): Uint8Array {
  const encoded = encoder.encode(`{"message":"${'a'.repeat(bytes - 14)}"}`);
  if (encoded.length !== bytes) throw new Error('fixture size');
  return encoded;
}

function input(overrides: Partial<GuardInput> = {}): GuardInput {
  return {
    method: 'POST',
    contentType: 'application/json',
    declaredBodyLength: null,
    body: streamOf(encoder.encode('{"name":"Ana"}')),
    ...overrides,
  };
}

describe('lead-request-guard — method (check 1)', () => {
  // @unit[lead-request-guard] @security[input-validation]
  it.each(['GET', 'OPTIONS', 'PUT', 'DELETE', 'PATCH', 'HEAD'])('refuses %s as method_not_allowed', async (method) => {
    const result = await guardLeadRequest(input({ method, body: null }));
    expect(result.verdict).toEqual({ kind: 'method_not_allowed' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('checks the method first: a GET with a wrong type and an oversized length is method_not_allowed, body never read', async () => {
    const { body, getReader } = scriptedBody([new Uint8Array(10)]);
    const result = await guardLeadRequest(
      input({ method: 'GET', contentType: 'text/plain', declaredBodyLength: 99999, body }),
    );
    expect([result.verdict, getReader.mock.calls.length]).toEqual([{ kind: 'method_not_allowed' }, 0]);
  });
});

describe('lead-request-guard — content type (check 2, ADR-0004, D10)', () => {
  // @unit[lead-request-guard]
  it('accepts application/json', async () => {
    const result = await guardLeadRequest(input());
    expect(result.verdict).toEqual({ kind: 'accepted', json: { name: 'Ana' } });
  });

  // @unit[lead-request-guard]
  it('compares the media type without its parameters: application/json; charset=utf-8 is accepted', async () => {
    const result = await guardLeadRequest(input({ contentType: 'application/json; charset=utf-8' }));
    expect(result.verdict.kind).toBe('accepted');
  });

  // @unit[lead-request-guard]
  it('compares the media type case-insensitively: Application/JSON is accepted', async () => {
    const result = await guardLeadRequest(input({ contentType: 'Application/JSON' }));
    expect(result.verdict.kind).toBe('accepted');
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a request without Content-Type as unsupported_media_type', async () => {
    const result = await guardLeadRequest(input({ contentType: null }));
    expect(result.verdict).toEqual({ kind: 'unsupported_media_type' });
  });

  /** The cross-site simple requests a <form> or text/plain can send without a preflight (ADR-0004). */
  // @unit[lead-request-guard] @security[input-validation]
  it.each([
    'text/plain',
    'text/plain;charset=UTF-8',
    'application/x-www-form-urlencoded',
    'multipart/form-data; boundary=----x',
    'application/json-patch+json',
    'text/json',
  ])('refuses %j as unsupported_media_type', async (contentType) => {
    const result = await guardLeadRequest(input({ contentType }));
    expect(result.verdict).toEqual({ kind: 'unsupported_media_type' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('checks the type before the length: text/plain with an oversized length is unsupported_media_type, body never read', async () => {
    const { body, getReader } = scriptedBody([new Uint8Array(10)]);
    const result = await guardLeadRequest(input({ contentType: 'text/plain', declaredBodyLength: 99999, body }));
    expect([result.verdict, getReader.mock.calls.length]).toEqual([{ kind: 'unsupported_media_type' }, 0]);
  });
});

describe('lead-request-guard — declared body length (check 3, range 0..32768 bytes, ADR-0012)', () => {
  // @unit[lead-request-guard]
  it('lets the minimum declared length, 0 bytes, through the length check (an empty body is then malformed_body)', async () => {
    const result = await guardLeadRequest(input({ declaredBodyLength: 0, body: streamOf() }));
    expect(result.verdict).toEqual({ kind: 'malformed_body' });
  });

  // @unit[lead-request-guard]
  it('accepts the maximum declared length, 32768 bytes, with a valid body of that size', async () => {
    const result = await guardLeadRequest(input({ declaredBodyLength: LIMIT, body: streamOf(jsonOfBytes(LIMIT)) }));
    expect([result.verdict.kind, result.bodyBytesAccepted]).toEqual(['accepted', LIMIT]);
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a declared length just above the range, 32769 bytes, without reading the body', async () => {
    const { body, getReader } = scriptedBody([jsonOfBytes(100)]);
    const result = await guardLeadRequest(input({ declaredBodyLength: LIMIT + 1, body }));
    expect([result.verdict, result.bodyBytesAccepted, getReader.mock.calls.length]).toEqual([
      { kind: 'body_too_large' },
      0,
      0,
    ]);
  });

  /** The design: "a value that is not a number counts as above". A non-number header reaches the guard as NaN. */
  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a declared length that is not a number as body_too_large, without reading the body', async () => {
    const { body, getReader } = scriptedBody([jsonOfBytes(100)]);
    const result = await guardLeadRequest(input({ declaredBodyLength: Number.NaN, body }));
    expect([result.verdict, getReader.mock.calls.length]).toEqual([{ kind: 'body_too_large' }, 0]);
  });

  /**
   * Assumption: a declared length just below the range (-1) is no valid length, so it is
   * treated like a value that is not a number: body_too_large, without reading the body.
   */
  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a declared length just below the range, -1, as body_too_large, without reading the body', async () => {
    const { body, getReader } = scriptedBody([jsonOfBytes(100)]);
    const result = await guardLeadRequest(input({ declaredBodyLength: -1, body }));
    expect([result.verdict, getReader.mock.calls.length]).toEqual([{ kind: 'body_too_large' }, 0]);
  });

  // @unit[lead-request-guard]
  it('accepts a small valid body sent without Content-Length', async () => {
    const result = await guardLeadRequest(input({ declaredBodyLength: null }));
    expect(result.verdict).toEqual({ kind: 'accepted', json: { name: 'Ana' } });
  });
});

describe('lead-request-guard — body actually received (check 4, ADR-0012, D1)', () => {
  // @unit[lead-request-guard]
  it('accepts a body of exactly 32768 bytes sent in chunks, and reports 32768 bytes accepted', async () => {
    const whole = jsonOfBytes(LIMIT);
    const result = await guardLeadRequest(input({ body: streamOf(whole.slice(0, 20000), whole.slice(20000)) }));
    expect([result.verdict.kind, result.bodyBytesAccepted]).toEqual(['accepted', LIMIT]);
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a body of 32769 bytes, just above the limit, as body_too_large', async () => {
    const whole = jsonOfBytes(LIMIT + 1);
    const result = await guardLeadRequest(input({ body: streamOf(whole.slice(0, LIMIT), whole.slice(LIMIT)) }));
    expect(result.verdict).toEqual({ kind: 'body_too_large' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('counts the body whatever the header says: Content-Length 100 with a 32769-byte body is body_too_large', async () => {
    const result = await guardLeadRequest(input({ declaredBodyLength: 100, body: streamOf(jsonOfBytes(LIMIT + 1)) }));
    expect(result.verdict).toEqual({ kind: 'body_too_large' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('counts bytes, not characters: 16389 characters that take 32769 UTF-8 bytes are body_too_large', async () => {
    const text = `{"m":"a${'ñ'.repeat(16380)}"}`;
    const bytes = encoder.encode(text);
    const result = await guardLeadRequest(input({ body: streamOf(bytes) }));
    expect([text.length < LIMIT, bytes.length, result.verdict]).toEqual([true, LIMIT + 1, { kind: 'body_too_large' }]);
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('stops reading the moment the count passes 32768: the chunk after it is never read', async () => {
    const { body, reader } = scriptedBody([
      new Uint8Array(16384),
      new Uint8Array(16384),
      new Uint8Array(1),
      new Uint8Array(65536),
    ]);
    const result = await guardLeadRequest(input({ body }));
    expect([result.verdict, reader.read.mock.calls.length]).toEqual([{ kind: 'body_too_large' }, 3]);
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('cancels the reader at once when the count passes 32768', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(LIMIT), new Uint8Array(1), new Uint8Array(1)]);
    await guardLeadRequest(input({ body }));
    expect(reader.cancel).toHaveBeenCalledTimes(1);
  });

  /** D1: a chunk of the assumed maximum, 65536 bytes, is the one chunk past the limit ever read. */
  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a first chunk of 65536 bytes (D1) and reads nothing after it', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(65536), new Uint8Array(65536)]);
    const result = await guardLeadRequest(input({ body }));
    expect([result.verdict, reader.read.mock.calls.length]).toEqual([{ kind: 'body_too_large' }, 1]);
  });

  /** "nothing past it is kept": the bytes accepted stay inside their range 0..32768. */
  // @unit[lead-request-guard]
  it('never reports more than 32768 bytes accepted when the body overflows', async () => {
    const { body } = scriptedBody([new Uint8Array(30000), new Uint8Array(65536)]);
    const result = await guardLeadRequest(input({ body }));
    expect([result.verdict.kind, result.bodyBytesAccepted <= LIMIT]).toEqual(['body_too_large', true]);
  });
});

describe('lead-request-guard — decoding and parsing (check 5)', () => {
  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a body that is not valid UTF-8 as malformed_body', async () => {
    const result = await guardLeadRequest(
      input({ body: streamOf(new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d])) }),
    );
    expect(result.verdict).toEqual({ kind: 'malformed_body' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a body that is not JSON as malformed_body', async () => {
    const result = await guardLeadRequest(input({ body: streamOf(encoder.encode('{"name":')) }));
    expect(result.verdict).toEqual({ kind: 'malformed_body' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a POST with no body at all as malformed_body', async () => {
    const result = await guardLeadRequest(input({ body: null }));
    expect(result.verdict).toEqual({ kind: 'malformed_body' });
  });

  // @unit[lead-request-guard] @security[input-validation]
  it('refuses a body stream that ends with no bytes as malformed_body', async () => {
    const result = await guardLeadRequest(input({ body: streamOf() }));
    expect(result.verdict).toEqual({ kind: 'malformed_body' });
  });

  // @unit[lead-request-guard]
  it('decodes multi-byte UTF-8 split across chunks into the parsed value', async () => {
    const bytes = encoder.encode('{"name":"José Ñandú"}');
    const result = await guardLeadRequest(input({ body: streamOf(bytes.slice(0, 13), bytes.slice(13)) }));
    expect(result.verdict).toEqual({ kind: 'accepted', json: { name: 'José Ñandú' } });
  });

  /** Injection: a __proto__ key is data, never run; it does not reach Object.prototype. */
  // @unit[lead-request-guard] @security[input-validation]
  it('parses a __proto__ key as plain data without polluting Object.prototype', async () => {
    const result = await guardLeadRequest(
      input({ body: streamOf(encoder.encode('{"__proto__":{"polluted":"yes"}}')) }),
    );
    expect([result.verdict.kind, ({} as Record<string, unknown>).polluted]).toEqual(['accepted', undefined]);
  });
});
