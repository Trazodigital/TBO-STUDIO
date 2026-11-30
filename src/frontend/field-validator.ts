// @unit[field-validator]
// Stub of field-validator (docs/design/frontend.md): the unit's signature and a default return, nothing else.

export type InvalidReason = 'unknown_field' | 'required' | 'invalid_email' | 'off_catalog' | 'too_long';

export type FieldVerdict = { valid: true; value: string } | { valid: false; reason: InvalidReason };

export function validateField(_fieldKey: string, _rawValue: string): FieldVerdict {
  return null as unknown as FieldVerdict;
}
