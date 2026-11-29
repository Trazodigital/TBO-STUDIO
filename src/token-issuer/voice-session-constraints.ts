// @unit[voice-session-constraints]
// Stub generated from docs/design/token-issuer.md, unit voice-session-constraints.
// Builds the fixed liveConnectConstraints that lock every credential to one
// model, modality, base instruction and tool.

export interface LiveConnectConstraints {
  model?: string;
  config?: {
    responseModalities?: string[];
    systemInstruction?: unknown;
    tools?: Array<{ functionDeclarations?: Array<Record<string, unknown>> }>;
    [key: string]: unknown;
  };
}

export function buildLiveConnectConstraints(): LiveConnectConstraints {
  return null as never;
}
