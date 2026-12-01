// @unit[voice-session-constraints]
// Unit tests of voice-session-constraints (docs/design/token-issuer.md), written before the code.
// Interface token-source crosses the trust boundary (outbound-calls): a leaked
// credential cannot open a session with another model, modality, prompt or tool
// (threats token-request E, token-source E).
import { describe, expect, it } from 'vitest';
import { llenarCampoDeclaration } from '../frontend/field-catalog';
import { buildLiveConnectConstraints } from './voice-session-constraints';

/** The nine brief field keys of the frontend's field-catalog (frontend design, D1). */
const FIELD_KEYS = ['name', 'phone', 'company', 'email', 'projectType', 'budget', 'timeline', 'industry', 'message'];

function onlyDeclaration(): Record<string, unknown> {
  const tools = buildLiveConnectConstraints().config?.tools ?? [];
  return (tools[0]?.functionDeclarations ?? [])[0] ?? {};
}

/** The codes of the four catalog fields of the frontend's field-catalog (frontend design, table of fields). */
const CATALOG_CODES = [
  ...['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other'],
  ...['lt10k', '10to20k', '20to30k', 'quote'],
  ...['urgent', '1to3', '3to6', 'flexible'],
  ...['retail', 'health', 'education', 'realestate', 'tech', 'services'],
];

/**
 * Assumption: the declaration's parameters are read from `parameters` or, if the
 * catalog uses JSON Schema, from `parametersJsonSchema`; the test does not fix which.
 */
function parameterSchema(): {
  properties?: Record<string, { type?: string; enum?: string[]; description?: string }>;
  required?: string[];
} {
  const declaration = onlyDeclaration();
  return (declaration.parameters ?? declaration.parametersJsonSchema ?? {}) as never;
}

describe('voice-session-constraints', () => {
  // @unit[voice-session-constraints] @security[outbound-calls]
  it('locks the credential to the model gemini-3.8-live', () => {
    expect(buildLiveConnectConstraints().model).toBe('gemini-3.8-live');
  });

  // @unit[voice-session-constraints] @security[outbound-calls]
  it('locks the response modalities to audio only', () => {
    expect(buildLiveConnectConstraints().config?.responseModalities).toEqual(['AUDIO']);
  });

  // @unit[voice-session-constraints] @security[outbound-calls]
  it('declares exactly one tool holding exactly one function, llenar_campo', () => {
    const tools = buildLiveConnectConstraints().config?.tools ?? [];
    const names = tools.flatMap((tool) => (tool.functionDeclarations ?? []).map((declaration) => declaration.name));
    expect(names).toEqual(['llenar_campo']);
  });

  /** Assumption (frontend D1): `campo` is an enum of exactly the nine field keys. */
  // @unit[voice-session-constraints] @security[outbound-calls]
  it('restricts the campo parameter of llenar_campo to the nine field keys', () => {
    const campo = parameterSchema().properties?.campo;
    expect([...(campo?.enum ?? [])].sort()).toEqual([...FIELD_KEYS].sort());
  });

  /** Assumption (frontend D1): `campo` and `valor` are both required parameters. */
  // @unit[voice-session-constraints]
  it('requires both campo and valor in llenar_campo', () => {
    expect([...(parameterSchema().required ?? [])].sort()).toEqual(['campo', 'valor']);
  });

  /**
   * D3: the declaration comes from the frontend's field-catalog, which this unit imports
   * and carries unchanged, so the frontend validates every call against the same one.
   * Assumption: field-catalog exports it as `llenarCampoDeclaration`; "unchanged" is
   * observed as deep equality, every description included.
   */
  // @unit[voice-session-constraints] @security[outbound-calls]
  it('carries the llenar_campo declaration of the frontend field-catalog unchanged (D3)', () => {
    expect(onlyDeclaration()).toEqual(llenarCampoDeclaration);
  });

  /**
   * Frontend D1: for a catalog field, `valor` is one of its codes, listed in the
   * parameter description, so the model is told every code it may send.
   */
  // @unit[voice-session-constraints] @security[outbound-calls]
  it('lists every catalog code in the description of the valor parameter', () => {
    const description = parameterSchema().properties?.valor?.description ?? '';
    expect(CATALOG_CODES.filter((code) => !description.includes(code))).toEqual([]);
  });

  /**
   * Assumption (D3, frontend D16 still open): only that a non-blank base system
   * instruction is locked into the credential is tested, not its wording. The
   * instruction may be a string or a Content with text parts.
   */
  // @unit[voice-session-constraints] @security[outbound-calls]
  it('locks a non-blank base system instruction into the constraints', () => {
    const instruction = buildLiveConnectConstraints().config?.systemInstruction;
    const text =
      typeof instruction === 'string'
        ? instruction
        : ((instruction as { parts?: Array<{ text?: string }> } | undefined)?.parts ?? [])
            .map((part) => part.text ?? '')
            .join('');
    expect(text.trim().length).toBeGreaterThan(0);
  });
});
