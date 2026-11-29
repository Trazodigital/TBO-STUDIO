// @unit[receipt-classifier]
// Stub generated from docs/design/lead-submitter.md (unit receipt-classifier):
// the signature from its inputs and outputs and a default return, nothing else.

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

export async function classifyReceipt(input: ReceiptInput): Promise<ReceiptResult> {
  void input;
  return null as unknown as ReceiptResult;
}
