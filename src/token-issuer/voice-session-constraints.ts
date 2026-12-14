// @unit[voice-session-constraints]
// Builds the fixed liveConnectConstraints that lock every credential to one
// model, modality, base instruction and tool (docs/design/token-issuer.md).
// Fixed values, not settings: a leaked credential cannot open a session with
// another model or prompt (threats token-request E, token-source E).

import { Modality } from '@google/genai';
import { llenarCampoDeclaration } from '../frontend/field-catalog.js';

export interface LiveConnectConstraints {
  model?: string;
  config?: {
    responseModalities?: string[];
    systemInstruction?: unknown;
    tools?: Array<{ functionDeclarations?: Array<Record<string, unknown>> }>;
    [key: string]: unknown;
  };
}

const MODEL = 'gemini-3.8-live';

/**
 * Assumption (D3, frontend D16 open): the wording of the base system instruction is
 * still open; this text is a placeholder that only locks the role and the one tool.
 */
const BASE_SYSTEM_INSTRUCTION =
  'You are the voice assistant of the TBO project brief. Help the visitor fill in the brief, ' +
  'one field at a time, and propose each value only by calling llenar_campo.';

export function buildLiveConnectConstraints(): LiveConnectConstraints {
  return {
    model: MODEL,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: BASE_SYSTEM_INSTRUCTION,
      // D3: the frontend field-catalog's declaration, carried unchanged, so the model is
      // told the same field keys and codes the frontend validates every call against.
      // The same object, only widened to the record type the constraints carry.
      tools: [{ functionDeclarations: [llenarCampoDeclaration as Record<string, unknown>] }],
    },
  };
}
