// @unit[field-validator]
// Unit tests of field-validator (docs/design/frontend.md), written before the code.
// Requirements: REQ-0031, REQ-0032 (name required, trim), REQ-0034 (phone and company may be
// empty), REQ-0037 (personal domains accepted), REQ-0038 (required before format), REQ-0039
// (the agreed regex, never HTML5), REQ-0041 (email.trim(), case kept), REQ-0050 ("" for a
// skipped question), REQ-0052, REQ-0106 (exact catalog codes, never mapped), REQ-0058 (message
// trimmed), REQ-0057 (line breaks kept), REQ-0121 (one rule set for typed, voice and review
// values), REQ-0153 (blank name refused), ADR-0016 (length limits).
// Interfaces capture and voice-channel cross the trust boundary: template input-validation.
//
// field-catalog runs for real: the validator reads its rules from it (calls: [field-catalog]).
import { describe, expect, it } from 'vitest';
import { validateField } from './field-validator';

const catalogs: [string, string[]][] = [
  ['projectType', ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other']],
  ['budget', ['lt10k', '10to20k', '20to30k', 'quote']],
  ['timeline', ['urgent', '1to3', '3to6', 'flexible']],
  ['industry', ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other']],
];

/** A valid address of exactly `length` code units. */
function emailOfLength(length: number): string {
  const domain = '@example.com';
  return 'a'.repeat(length - domain.length) + domain;
}

describe('field-validator — unknown field', () => {
  // @unit[field-validator] @security[input-validation]
  it.each(['password', 'Name', 'correo', '', 'secret'])('refuses the unknown key %j as unknown_field', (key) => {
    expect(validateField(key, 'x')).toEqual({ valid: false, reason: 'unknown_field' });
  });

  /** A key inherited by every object is still not a field of the catalog. */
  // @unit[field-validator] @security[input-validation]
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'refuses the prototype key %j as unknown_field',
    (key) => {
      expect(validateField(key, 'x')).toEqual({ valid: false, reason: 'unknown_field' });
    },
  );
});

describe('field-validator — name (REQ-0031, REQ-0032, REQ-0153)', () => {
  // @unit[field-validator]
  it('accepts a name and gives it back trimmed', () => {
    expect(validateField('name', '  Ana López \t')).toEqual({ valid: true, value: 'Ana López' });
  });

  // @unit[field-validator] @security[input-validation]
  it.each(['', '   ', '\t\n '])('refuses a name empty after trim (%j) as required', (raw) => {
    expect(validateField('name', raw)).toEqual({ valid: false, reason: 'required' });
  });

  /** Captured values are plain text: the validator stores, never runs (rendered as text, threat capture T, E). */
  // @unit[field-validator] @security[input-validation]
  it('keeps markup in a name as plain text, unchanged', () => {
    const markup = '<img src=x onerror=alert(1)>';
    expect(validateField('name', markup)).toEqual({ valid: true, value: markup });
  });
});

describe('field-validator — optional text (REQ-0032, REQ-0034)', () => {
  // @unit[field-validator]
  it.each(['phone', 'company'])('accepts %s empty', (key) => {
    expect(validateField(key, '')).toEqual({ valid: true, value: '' });
  });

  // @unit[field-validator]
  it.each(['phone', 'company'])('stores %s with only spaces as the empty string', (key) => {
    expect(validateField(key, '    ')).toEqual({ valid: true, value: '' });
  });

  // @unit[field-validator]
  it('trims the phone and keeps its leading +', () => {
    expect(validateField('phone', ' +52 55 1234 5678 ')).toEqual({ valid: true, value: '+52 55 1234 5678' });
  });

  // @unit[field-validator]
  it('trims the company', () => {
    expect(validateField('company', '  Acme SA  ')).toEqual({ valid: true, value: 'Acme SA' });
  });
});

describe('field-validator — email (REQ-0037, REQ-0038, REQ-0039, REQ-0041)', () => {
  // @unit[field-validator]
  it('gives back email.trim() without changing the case (REQ-0041)', () => {
    const verdict = validateField('email', '  Ana.Lopez@Example.COM  ');
    expect(verdict).toEqual({ valid: true, value: 'Ana.Lopez@Example.COM' });
  });

  // @unit[field-validator]
  it('accepts a personal domain, persona@gmail.com (REQ-0037)', () => {
    expect(validateField('email', 'persona@gmail.com')).toEqual({ valid: true, value: 'persona@gmail.com' });
  });

  // @unit[field-validator]
  it('refuses an empty email as required (REQ-0038 happy)', () => {
    expect(validateField('email', '')).toEqual({ valid: false, reason: 'required' });
  });

  // @unit[field-validator]
  it('refuses an email of only spaces as required, before any format check (REQ-0038 error)', () => {
    expect(validateField('email', '    ')).toEqual({ valid: false, reason: 'required' });
  });

  // @unit[field-validator] @security[input-validation]
  it('refuses usuario@localhost as invalid_email, without HTML5 (REQ-0039 error)', () => {
    expect(validateField('email', 'usuario@localhost')).toEqual({ valid: false, reason: 'invalid_email' });
  });

  // @unit[field-validator] @security[input-validation]
  it.each(['ana', 'ana@', '@example.com', 'ana@.com', 'ana @example.com', 'ana@exa mple.com', 'ana@@example.com'])(
    'refuses %j, which does not match the agreed regex, as invalid_email (REQ-0039 happy)',
    (raw) => {
      expect(validateField('email', raw)).toEqual({ valid: false, reason: 'invalid_email' });
    },
  );

  /** The agreed regex, not a stricter library check: these match it. */
  // @unit[field-validator]
  it.each(['ana@example.c', 'ana..lopez@example.com', 'ñandú@ejemplo.mx', 'a+b@sub.example.org'])(
    'accepts %j, which matches the agreed regex',
    (raw) => {
      expect(validateField('email', raw)).toEqual({ valid: true, value: raw });
    },
  );

  /**
   * Markup with no space and no extra @ matches the agreed regex: it is kept as plain text, unchanged,
   * never run (values are rendered as React text, threat capture T, E).
   */
  // @unit[field-validator] @security[input-validation]
  it('accepts "><script>@x.com, which matches the agreed regex, as plain text, unchanged', () => {
    const markup = '"><script>@x.com';
    expect(validateField('email', markup)).toEqual({ valid: true, value: markup });
  });
});

describe('field-validator — catalogs (REQ-0050, REQ-0052, REQ-0106)', () => {
  const valid = catalogs.flatMap(([key, codes]) => codes.map((code) => [key, code] as const));

  // @unit[field-validator]
  it.each(valid)('accepts %s = %j, an exact code of its catalog', (key, code) => {
    expect(validateField(key, code)).toEqual({ valid: true, value: code });
  });

  // @unit[field-validator]
  it.each(catalogs.map(([key]) => key))('accepts %s empty, the value of a skipped question (REQ-0050)', (key) => {
    expect(validateField(key, '')).toEqual({ valid: true, value: '' });
  });

  /** REQ-0106 error: a variant is refused, never normalized to a near option. */
  // @unit[field-validator] @security[input-validation]
  it.each([
    ['projectType', 'Landing Page'],
    ['projectType', 'LANDING'],
    ['projectType', 'landing-page'],
    ['budget', '10k'],
    ['timeline', '1-3'],
    ['industry', 'Salud'],
    ['industry', "retail' OR '1'='1"],
  ])('refuses %s = %j as off_catalog', (key, raw) => {
    expect(validateField(key, raw)).toEqual({ valid: false, reason: 'off_catalog' });
  });

  /** REQ-0106 happy: a code is recognized only in its own catalog, without inferring another one. */
  // @unit[field-validator] @security[input-validation]
  it.each([
    ['projectType', 'quote'],
    ['budget', 'landing'],
    ['timeline', 'retail'],
    ['industry', 'urgent'],
  ])('refuses %s = %j, a code of another catalog, as off_catalog', (key, raw) => {
    expect(validateField(key, raw)).toEqual({ valid: false, reason: 'off_catalog' });
  });
});

describe('field-validator — message (REQ-0057, REQ-0058)', () => {
  // @unit[field-validator]
  it('gives back message.trim()', () => {
    expect(validateField('message', '  Quiero una tienda.  \n')).toEqual({ valid: true, value: 'Quiero una tienda.' });
  });

  // @unit[field-validator]
  it('stores a message of only spaces as the empty string (REQ-0058 error)', () => {
    expect(validateField('message', '   \n  ')).toEqual({ valid: true, value: '' });
  });

  // @unit[field-validator]
  it('keeps the line breaks inside the message', () => {
    const text = 'Línea uno\nLínea dos\r\nLínea tres';
    expect(validateField('message', text)).toEqual({ valid: true, value: text });
  });
});

describe('field-validator — length limits (ADR-0016, in UTF-16 code units)', () => {
  const limits: [string, number][] = [
    ['name', 120],
    ['phone', 40],
    ['company', 120],
    ['message', 4000],
  ];

  // @unit[field-validator]
  it.each(limits)('accepts %s at its maximum, %i code units', (key, limit) => {
    expect(validateField(key, 'x'.repeat(limit))).toEqual({ valid: true, value: 'x'.repeat(limit) });
  });

  // @unit[field-validator] @security[input-validation]
  it.each(limits)('refuses %s just above its maximum (%i + 1) as too_long', (key, limit) => {
    expect(validateField(key, 'x'.repeat(limit + 1))).toEqual({ valid: false, reason: 'too_long' });
  });

  // @unit[field-validator]
  it('accepts an email at its maximum, 254 code units', () => {
    expect(validateField('email', emailOfLength(254))).toEqual({ valid: true, value: emailOfLength(254) });
  });

  // @unit[field-validator] @security[input-validation]
  it('refuses a well-formed email just above its maximum, 255 code units, as too_long', () => {
    expect(validateField('email', emailOfLength(255))).toEqual({ valid: false, reason: 'too_long' });
  });

  // @unit[field-validator]
  it('accepts a phone at the smallest limit of the catalog, 40 code units (min of the limit range)', () => {
    expect(validateField('phone', '1'.repeat(40))).toEqual({ valid: true, value: '1'.repeat(40) });
  });

  /** Assumption: the limit applies to the trimmed value, the one that is stored. */
  // @unit[field-validator]
  it('counts the limit after trim: 120 code units with spaces around are a valid name', () => {
    expect(validateField('name', `   ${'n'.repeat(120)}   `)).toEqual({ valid: true, value: 'n'.repeat(120) });
  });

  /** The unit is the UTF-16 code unit: an emoji outside the BMP counts as two. */
  // @unit[field-validator]
  it('counts UTF-16 code units: 60 emoji (120 units) are a valid name, 61 (122 units) are too_long', () => {
    const sixty = validateField('name', '😀'.repeat(60));
    const sixtyOne = validateField('name', '😀'.repeat(61));
    expect([sixty.valid, sixtyOne]).toEqual([true, { valid: false, reason: 'too_long' }]);
  });

  /** The rules run in order: the email format is checked before its length. */
  // @unit[field-validator]
  it('reports invalid_email, not too_long, for an oversized value that is not an address', () => {
    expect(validateField('email', 'x'.repeat(300))).toEqual({ valid: false, reason: 'invalid_email' });
  });

  /** A required field empty is reported first, before any other rule. */
  // @unit[field-validator]
  it('reports required, not invalid_email, for an email that is empty after trim', () => {
    expect(validateField('email', ' \t ')).toEqual({ valid: false, reason: 'required' });
  });
});
