// @unit[lead-brief-schema] @sdoc[REQ-0069] @sdoc[REQ-0195] @sdoc[REQ-0200] @sdoc[REQ-0127] @sdoc[REQ-0163] @sdoc[REQ-0145]
// Checks the parsed body against the nine-field brief and returns the trimmed
// brief or the names of the fields that fail (docs/design/lead-submitter.md,
// D2, D3, D8). A refusal names fields of the closed set only, never a value or
// a Zod message, so a 400 cannot echo the input.
import { z } from 'zod';
// D3: the nine names, the four catalogs and the regex are the frontend field-catalog's,
// imported, so the server checks exactly what the frontend validates.
import { EMAIL_PATTERN, fields, type FieldDefinition, type FieldKey } from '../frontend/field-catalog.js';

export type BriefField = FieldKey;

export type LeadBrief = Record<BriefField, string>;

export type SchemaResult = { kind: 'valid'; brief: LeadBrief } | { kind: 'invalid'; fields: BriefField[] };

export interface BriefCheck {
  result: SchemaResult;
  /** count, range 0..9 */
  invalidFieldCount: number;
}

/** The nine names, in the order they are delivered (the catalog's order). */
export const BRIEF_FIELDS: readonly BriefField[] = Object.freeze(fields.map((definition) => definition.key));

/** `.trim()` runs before every check, and the trimmed value is what is delivered. */
const text = () => z.string().trim();

/**
 * The rule of one field after trim. D2: the catalog's length limits are the frontend's and
 * are not enforced here; the 32768-byte body limit of lead-request-guard is the only bound.
 */
function fieldRule(definition: FieldDefinition): z.ZodType<string> {
  switch (definition.kind) {
    case 'email':
      // The agreed regex (REQ-0145), never Zod's own email(); personal domains pass.
      return text().regex(EMAIL_PATTERN);
    case 'catalog': {
      // Empty is allowed (Prefiero no decir); otherwise an exact code of the catalog.
      const codes = definition.options.map((option) => option.code);
      return text().refine((value) => value === '' || codes.includes(value));
    }
    default:
      return definition.required ? text().min(1) : text();
  }
}

const shape = Object.fromEntries(fields.map((definition) => [definition.key, fieldRule(definition)])) as Record<
  BriefField,
  z.ZodType<string>
>;

// Strict: an unknown key — a client-sent correlation_id or secret included (D8) — is an invalid brief.
const briefSchema = z.strictObject(shape);

export function checkLeadBrief(json: unknown): BriefCheck {
  const parsed = briefSchema.safeParse(json);
  if (parsed.success) {
    const brief = Object.fromEntries(BRIEF_FIELDS.map((field) => [field, parsed.data[field]])) as LeadBrief;
    return { result: { kind: 'valid', brief }, invalidFieldCount: 0 };
  }
  // Only names of the nine; an unknown key's name is the client's text and gets no name of its own.
  const invalid = new Set<BriefField>();
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (isBriefField(field)) invalid.add(field);
  }
  const invalidFields = BRIEF_FIELDS.filter((field) => invalid.has(field));
  return { result: { kind: 'invalid', fields: invalidFields }, invalidFieldCount: invalidFields.length };
}

function isBriefField(key: unknown): key is BriefField {
  return typeof key === 'string' && (BRIEF_FIELDS as readonly string[]).includes(key);
}
