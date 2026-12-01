// @unit[receipt-classifier] @sdoc[REQ-0074] @sdoc[REQ-0146] @sdoc[REQ-0164] @sdoc[REQ-0080]
// Decides from the webhook's final answer whether it confirms receipt of the
// lead (docs/design/lead-submitter.md, ADR-0005, D5, D6). Only a non-2xx, a
// text/html page or a JSON error is a failure; every other 2xx is receipt.

export interface ReceiptInput {
  status: number;
  contentType: string | null;
  body: ReadableStream<Uint8Array> | null;
}

export interface ReceiptResult {
  verdict: 'received' | 'failed';
  /** bytes, range 0..16384 */
  answerBytesRead: number;
}

/** D6: the receiver's JSON is a few bytes; the answer is read up to this many. */
const MAX_ANSWER_BYTES = 16384;

export async function classifyReceipt(input: ReceiptInput): Promise<ReceiptResult> {
  // ADR-0005 case 1 decides alone: the answer of a non-2xx is never read.
  if (input.status < 200 || input.status > 299) return { verdict: 'failed', answerBytesRead: 0 };
  // Case 2: Apps Script's error or permission page.
  if (mediaType(input.contentType) === 'text/html') return { verdict: 'failed', answerBytesRead: 0 };
  if (input.body === null) return { verdict: 'received', answerBytesRead: 0 };

  const answer = await readBounded(input.body);
  if (answer === null) return { verdict: 'received', answerBytesRead: MAX_ANSWER_BYTES };
  return { verdict: isJsonError(answer) ? 'failed' : 'received', answerBytesRead: answer.byteLength };
}

/** The media type without its parameters, lower-cased; null when absent. */
export function mediaType(contentType: string | null): string | null {
  if (contentType === null) return null;
  return (contentType.split(';')[0] ?? '').trim().toLowerCase();
}

/** The whole answer when it fits in 16384 bytes; null when it is longer, after cancelling the rest. */
async function readBounded(body: ReadableStream<Uint8Array>): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ANSWER_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    whole.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return whole;
}

/** D5: a top-level JSON object whose `ok` is false or that has an `error` member. */
function isJsonError(answer: Uint8Array): boolean {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8').decode(answer));
  } catch {
    return false;
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return false;
  return (json as { ok?: unknown }).ok === false || Object.hasOwn(json, 'error');
}
