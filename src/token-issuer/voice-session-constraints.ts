// @unit[voice-session-constraints]
// Builds the fixed liveConnectConstraints that lock every credential to one
// model, modality, base instruction and tool (docs/design/token-issuer.md).
// Fixed values, not settings: a leaked credential cannot open a session with
// another model or prompt (threats token-request E, token-source E).

import { Modality, Type } from '@google/genai';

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
 * Assumption (D3, open): the design takes the llenar_campo declaration from the
 * frontend's field-catalog at src/shared/field-catalog.ts, which does not exist yet
 * (the frontend's catalog is still a stub in src/frontend). Until it is built and
 * shared, the nine field keys are held here, in the frontend catalog's order
 * (frontend D1); they must be replaced by the import once the module exists.
 */
const FIELD_KEYS = ['name', 'phone', 'company', 'email', 'projectType', 'budget', 'timeline', 'industry', 'message'];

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
      tools: [
        {
          functionDeclarations: [
            {
              name: 'llenar_campo',
              description: 'Proposes a value for one field of the project brief.',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  campo: { type: Type.STRING, enum: [...FIELD_KEYS] },
                  valor: { type: Type.STRING },
                },
                required: ['campo', 'valor'],
              },
            },
          ],
        },
      ],
    },
  };
}
