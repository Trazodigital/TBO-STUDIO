// @unit[lead-brief-schema] @sdoc[REQ-0069] @sdoc[REQ-0195] @sdoc[REQ-0200] @sdoc[REQ-0127] @sdoc[REQ-0163] @sdoc[REQ-0145]
// Checks the parsed body against the nine-field brief and returns the trimmed
// brief or the names of the fields that fail (docs/design/lead-submitter.md,
// D2, D3, D8). A refusal names fields of the closed set only, never a value or
// a Zod message, so a 400 cannot echo the input.
import { z } from 'zod';

export type BriefField =
  'name' | 'phone' | 'company' | 'email' | 'projectType' | 'budget' | 'timeline' | 'industry' | 'message';

export type LeadBrief = Record<BriefField, string>;

export type SchemaResult = { kind: 'valid'; brief: LeadBrief } | { kind: 'invalid'; fields: BriefField[] };

export interface BriefCheck {
  result: SchemaResult;
  /** count, range 0..9 */
  invalidFieldCount: number;
}

// Assumption (D3): the design imports the names, catalogs and regex from the frontend's
// field-catalog (src/shared/field-catalog.ts), which is still a stub; they are held here,
// with the same values from wishes.md, until that unit is built and can be imported.
/** The nine names, in the order they are delivered. */
export const BRIEF_FIELDS: readonly BriefField[] = [
  'name',
  'phone',
  'company',
  'email',
  'projectType',
  'budget',
  'timeline',
  'industry',
  'message',
];

/** The agreed regex (REQ-0145), never Zod's own email(); personal domains pass. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PROJECT_TYPES = ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other'];
const BUDGETS = ['lt10k', '10to20k', '20to30k', 'quote'];
const TIMELINES = ['urgent', '1to3', '3to6', 'flexible'];
const INDUSTRIES = ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other'];

/** `.trim()` runs before every check, and the trimmed value is what is delivered. */
const text = () => z.string().trim();
/** Empty is allowed (Prefiero no decir); otherwise an exact catalog value. */
const catalog = (values: readonly string[]) => text().refine((value) => value === '' || values.includes(value));

// D2: no length limit per field beyond the 32768-byte body limit of lead-request-guard.
// Strict: an unknown key — a client-sent correlation_id or secret included (D8) — is an invalid brief.
const briefSchema = z.strictObject({
  name: text().min(1),
  phone: text(),
  company: text(),
  email: text().regex(EMAIL_PATTERN),
  projectType: catalog(PROJECT_TYPES),
  budget: catalog(BUDGETS),
  timeline: catalog(TIMELINES),
  industry: catalog(INDUSTRIES),
  message: text(),
});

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
  const fields = BRIEF_FIELDS.filter((field) => invalid.has(field));
  return { result: { kind: 'invalid', fields }, invalidFieldCount: fields.length };
}

function isBriefField(key: unknown): key is BriefField {
  return typeof key === 'string' && (BRIEF_FIELDS as readonly string[]).includes(key);
}
