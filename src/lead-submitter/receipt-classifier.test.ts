// @unit[receipt-classifier]
// Unit tests of receipt-classifier (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0074, REQ-0146, REQ-0164 (a 2xx, even without a body, is receipt;
// a failure is never a receipt), REQ-0080 (a 5xx is an HTTP return). ADR-0005, D5, D6.
// Interface validated-delivery (lead-submitter -> lead-webhook) leaves the product:
// template outbound-calls (a malformed answer is handled).
import { describe, expect, it, vi } from 'vitest';
import { classifyReceipt, type ReceiptInput } from './receipt-classifier';

const MAX = 16384;
const encoder = new TextEncoder();

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

const text = (value: string) => streamOf(encoder.encode(value));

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
  const body = {
    getReader: vi.fn(() => reader),
    cancel: vi.fn(async () => undefined),
  } as unknown as ReadableStream<Uint8Array>;
  return { body, reader };
}

/** A JSON error of exactly `bytes` bytes, padded with spaces JSON allows: {"ok":false}   … */
function jsonErrorOfBytes(bytes: number): Uint8Array {
  const core = '{"ok":false}';
  return encoder.encode(core + ' '.repeat(bytes - core.length));
}

const answer = (overrides: Partial<ReceiptInput>): ReceiptInput => ({
  status: 200,
  contentType: 'application/json',
  body: null,
  ...overrides,
});

describe('receipt-classifier — status (ADR-0005 case 1, REQ-0080, REQ-0146 error)', () => {
  // @unit[receipt-classifier] @security[outbound-calls]
  it.each([199, 300, 302, 400, 401, 404, 429, 500, 502, 503])(
    'says failed for a final status %d, not 2xx',
    async (status) => {
      const result = await classifyReceipt(answer({ status, body: text('{"ok":true}') }));
      expect(result.verdict).toBe('failed');
    },
  );

  /** Assumption: case 1 decides alone, so the answer of a non-2xx is not read. */
  // @unit[receipt-classifier]
  it('reads no byte of the answer of a non-2xx', async () => {
    const result = await classifyReceipt(answer({ status: 500, body: text('{"error":"x"}') }));
    expect(result).toEqual({ verdict: 'failed', answerBytesRead: 0 });
  });

  // @unit[receipt-classifier]
  it.each([200, 201, 202, 204, 299])('says received for an empty %d, the 2xx bounds included', async (status) => {
    const result = await classifyReceipt(answer({ status, contentType: null, body: null }));
    expect(result.verdict).toBe('received');
  });
});

describe('receipt-classifier — a 2xx is receipt, even without a body (REQ-0074, REQ-0146, REQ-0164)', () => {
  // @unit[receipt-classifier]
  it('says received for a 200 with no body at all, reading 0 bytes (minimum)', async () => {
    expect(await classifyReceipt(answer({ body: null }))).toEqual({ verdict: 'received', answerBytesRead: 0 });
  });

  // @unit[receipt-classifier]
  it('says received for a 200 whose body stream ends with no bytes', async () => {
    expect((await classifyReceipt(answer({ body: streamOf() }))).verdict).toBe('received');
  });

  // @unit[receipt-classifier]
  it('says received for a JSON success, {"ok": true}', async () => {
    expect((await classifyReceipt(answer({ body: text('{"ok": true}') }))).verdict).toBe('received');
  });

  // @unit[receipt-classifier]
  it.each([
    ['other JSON', 'application/json', '{"result":"stored","row":42}'],
    ['a JSON array', 'application/json', '[]'],
    ['plain text OK', 'text/plain', 'OK'],
    ['JSON that does not parse', 'application/json', '{"ok":fal'],
    ['no content type', null, 'done'],
  ])('says received for a 2xx carrying %s', async (_label, contentType, body) => {
    expect((await classifyReceipt(answer({ contentType, body: text(body) }))).verdict).toBe('received');
  });

  /** D5: only a top-level `ok: false` or `error` member is a JSON error. */
  // @unit[receipt-classifier]
  it('says received when the error member is nested, not at the top level (D5)', async () => {
    expect((await classifyReceipt(answer({ body: text('{"data":{"error":"x"}}') }))).verdict).toBe('received');
  });

  // @unit[receipt-classifier]
  it('reports the bytes of the answer it read', async () => {
    const result = await classifyReceipt(answer({ body: text('{"ok":true}') }));
    expect(result).toEqual({ verdict: 'received', answerBytesRead: 11 });
  });
});

describe('receipt-classifier — the two 2xx failures of ADR-0005', () => {
  // @unit[receipt-classifier] @security[outbound-calls]
  it('says failed for a 2xx with Content-Type text/html, the Apps Script error page (case 2)', async () => {
    const result = await classifyReceipt(answer({ contentType: 'text/html', body: text('<html>Error</html>') }));
    expect(result.verdict).toBe('failed');
  });

  /** Assumption: like the guard, the media type is compared case-insensitively and without parameters. */
  // @unit[receipt-classifier] @security[outbound-calls]
  it.each(['text/html; charset=utf-8', 'Text/HTML'])(
    'says failed for a 2xx with Content-Type %j',
    async (contentType) => {
      const result = await classifyReceipt(answer({ contentType, body: text('<html></html>') }));
      expect(result.verdict).toBe('failed');
    },
  );

  // @unit[receipt-classifier] @security[outbound-calls]
  it('says failed for a 2xx text/html even with an empty body', async () => {
    const result = await classifyReceipt(answer({ contentType: 'text/html', body: null }));
    expect(result.verdict).toBe('failed');
  });

  // @unit[receipt-classifier] @security[outbound-calls]
  it.each([
    ['ok false', '{"ok":false}'],
    ['an error member', '{"error":"sheet locked"}'],
    ['ok false and an error', '{"ok":false,"error":"bad secret"}'],
    ['ok true but an error member', '{"ok":true,"error":"quota"}'],
  ])('says failed for a 2xx whose body is a JSON error: %s (case 3, D5)', async (_label, body) => {
    expect((await classifyReceipt(answer({ body: text(body) }))).verdict).toBe('failed');
  });

  // @unit[receipt-classifier] @security[outbound-calls]
  it('reads a JSON error split across chunks as one body', async () => {
    const bytes = encoder.encode('{"ok":false}');
    const result = await classifyReceipt(answer({ body: streamOf(bytes.slice(0, 5), bytes.slice(5)) }));
    expect(result.verdict).toBe('failed');
  });
});

describe('receipt-classifier — answer read up to 16384 bytes (range 0..16384, D6)', () => {
  // @unit[receipt-classifier] @security[outbound-calls]
  it('reads a JSON error of exactly 16384 bytes (maximum) and says failed', async () => {
    const result = await classifyReceipt(answer({ body: streamOf(jsonErrorOfBytes(MAX)) }));
    expect(result).toEqual({ verdict: 'failed', answerBytesRead: MAX });
  });

  /** D6: a 2xx longer than 16384 bytes that is not text/html is not one of the receiver's errors. */
  // @unit[receipt-classifier]
  it('says received for a body of 16385 bytes, just above the limit, even if it starts like a JSON error', async () => {
    const whole = jsonErrorOfBytes(MAX + 1);
    const result = await classifyReceipt(answer({ body: streamOf(whole.slice(0, MAX), whole.slice(MAX)) }));
    expect(result.verdict).toBe('received');
  });

  // @unit[receipt-classifier] @security[outbound-calls]
  it('cancels the rest of an answer longer than 16384 bytes', async () => {
    const { body, reader } = scriptedBody([new Uint8Array(MAX), new Uint8Array(1), new Uint8Array(65536)]);
    await classifyReceipt(answer({ body }));
    expect(reader.cancel).toHaveBeenCalledTimes(1);
  });

  // @unit[receipt-classifier] @security[outbound-calls]
  it('stops reading once past 16384 bytes: a long answer never makes it read every chunk', async () => {
    const { body, reader } = scriptedBody(Array.from({ length: 10 }, () => new Uint8Array(MAX)));
    const result = await classifyReceipt(answer({ body }));
    expect([result.verdict, reader.read.mock.calls.length <= 2]).toEqual(['received', true]);
  });

  // @unit[receipt-classifier]
  it('never reports more than 16384 bytes read', async () => {
    const { body } = scriptedBody([new Uint8Array(10000), new Uint8Array(65536)]);
    const result = await classifyReceipt(answer({ body }));
    expect([result.verdict, result.answerBytesRead <= MAX]).toEqual(['received', true]);
  });
});
