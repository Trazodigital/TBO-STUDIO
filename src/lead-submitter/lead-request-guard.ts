// @unit[lead-request-guard]
// Stub generated from docs/design/lead-submitter.md (unit lead-request-guard):
// the signature from its inputs and outputs and a default return, nothing else.

export type GuardRefusal = 'method_not_allowed' | 'unsupported_media_type' | 'body_too_large' | 'malformed_body';

export type GuardVerdict = { kind: 'accepted'; json: unknown } | { kind: GuardRefusal };

export interface GuardInput {
  method: string;
  contentType: string | null;
  /** bytes, range 0..32768 */
  declaredBodyLength: number | null;
  body: ReadableStream<Uint8Array> | null;
}

export interface GuardResult {
  verdict: GuardVerdict;
  /** bytes, range 0..32768 */
  bodyBytesAccepted: number;
}

export async function guardLeadRequest(input: GuardInput): Promise<GuardResult> {
  void input;
  return null as unknown as GuardResult;
}
