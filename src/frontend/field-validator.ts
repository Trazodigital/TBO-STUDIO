// @unit[field-validator] @sdoc[REQ-0121] @sdoc[REQ-0039] @sdoc[REQ-0106]
// Normalizes a value for one field with trim() and says whether it is valid, and if not why, by
// the catalog's rules (docs/design/frontend.md, field-validator). The same function serves typed
// values, voice values and the review check, so the rules cannot drift (REQ-0121).
import { EMAIL_PATTERN, fields, type FieldDefinition } from './field-catalog';

export type InvalidReason = 'unknown_field' | 'required' | 'invalid_email' | 'off_catalog' | 'too_long';

export type FieldVerdict = { valid: true; value: string } | { valid: false; reason: InvalidReason };

/** A Map, not an object: a key inherited by every object is never a field. */
const definitions: ReadonlyMap<string, FieldDefinition> = new Map(
  fields.map((definition) => [definition.key, definition]),
);

const refuse = (reason: InvalidReason): FieldVerdict => ({ valid: false, reason });

export function validateField(fieldKey: string, rawValue: string): FieldVerdict {
  const definition = definitions.get(fieldKey);
  if (definition === undefined) return refuse('unknown_field');

  if (definition.kind === 'catalog') {
    // An exact code or "", never mapped to a near option (REQ-0052, REQ-0106, REQ-0050).
    const known = rawValue === '' || definition.options.some((option) => option.code === rawValue);
    return known ? { valid: true, value: rawValue } : refuse('off_catalog');
  }

  const value = rawValue.trim();
  if (definition.required && value === '') return refuse('required');
  if (definition.kind === 'email' && !EMAIL_PATTERN.test(value)) return refuse('invalid_email');
  // Assumption (tester's, kept): the limit applies to the trimmed value, the one stored.
  if (definition.maxLength !== null && value.length > definition.maxLength) return refuse('too_long');
  return { valid: true, value };
}
