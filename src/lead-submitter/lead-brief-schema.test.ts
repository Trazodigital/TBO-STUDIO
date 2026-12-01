// @unit[lead-brief-schema]
// Unit tests of lead-brief-schema (docs/design/lead-submitter.md), written before the code.
// Requirements: REQ-0069, REQ-0195, REQ-0200 (invalid payload never crosses the boundary),
// REQ-0127, REQ-0163 (validation on the server), REQ-0145 (email.trim() against the agreed
// regex, personal domains accepted), REQ-0057 (line breaks kept). D2, D3, D8.
// Interface lead-request (frontend -> lead-submitter) crosses the trust boundary:
// template input-validation.
import { describe, expect, it } from 'vitest';
import { checkLeadBrief, type BriefField, type LeadBrief } from './lead-brief-schema';

const BRIEF: LeadBrief = {
  name: 'Ana López',
  phone: '+52 55 1234 5678',
  company: 'Acme',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: '10to20k',
  timeline: '1to3',
  industry: 'retail',
  message: 'First line\nSecond line',
};

const FIELDS: BriefField[] = [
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

const invalidFields = (json: unknown) => {
  const { result } = checkLeadBrief(json);
  return result.kind === 'invalid' ? [...result.fields].sort() : result.kind;
};

describe('lead-brief-schema — a valid brief (REQ-0127, REQ-0163 happy)', () => {
  // @unit[lead-brief-schema]
  it('gives back the brief as valid, with no invalid field (count at its minimum, 0)', () => {
    expect(checkLeadBrief(BRIEF)).toEqual({ result: { kind: 'valid', brief: BRIEF }, invalidFieldCount: 0 });
  });

  // @unit[lead-brief-schema]
  it('trims every one of the nine values and gives back the trimmed brief', () => {
    const padded = Object.fromEntries(Object.entries(BRIEF).map(([key, value]) => [key, `  ${value} \t`]));
    expect(checkLeadBrief(padded).result).toEqual({ kind: 'valid', brief: BRIEF });
  });

  // @unit[lead-brief-schema]
  it('keeps the line breaks inside the message (REQ-0057)', () => {
    const { result } = checkLeadBrief({ ...BRIEF, message: 'One\nTwo\r\nThree' });
    expect(result.kind === 'valid' ? result.brief.message : result.kind).toBe('One\nTwo\r\nThree');
  });

  // @unit[lead-brief-schema]
  it.each(['phone', 'company', 'projectType', 'budget', 'timeline', 'industry', 'message'] as BriefField[])(
    'allows %s to be empty',
    (field) => {
      expect(checkLeadBrief({ ...BRIEF, [field]: '' }).result).toEqual({
        kind: 'valid',
        brief: { ...BRIEF, [field]: '' },
      });
    },
  );

  /** D2: no per-field length limit beyond the 32768-byte body. */
  // @unit[lead-brief-schema]
  it('sets no length limit of its own: a 30000-character message is valid (D2)', () => {
    expect(checkLeadBrief({ ...BRIEF, message: 'x'.repeat(30000) }).result.kind).toBe('valid');
  });
});

describe('lead-brief-schema — name', () => {
  // @unit[lead-brief-schema] @security[input-validation]
  it.each(['', '   ', '\n\t '])('refuses a name that is empty after trim (%j)', (name) => {
    expect(invalidFields({ ...BRIEF, name })).toEqual(['name']);
  });
});

describe('lead-brief-schema — email (REQ-0145, REQ-0069 error, REQ-0195 error)', () => {
  // @unit[lead-brief-schema] @security[input-validation]
  it.each([
    '',
    'ana',
    'ana@example',
    '@example.com',
    'ana@.com',
    'ana @example.com',
    'ana@exa mple.com',
    'ana@@example.com',
  ])('refuses an email that does not match the agreed regex (%j)', (email) => {
    expect(invalidFields({ ...BRIEF, email })).toEqual(['email']);
  });

  // @unit[lead-brief-schema]
  it('trims the email before the regex: "  ana@example.com  " is valid and delivered trimmed', () => {
    const { result } = checkLeadBrief({ ...BRIEF, email: '  ana@example.com  ' });
    expect(result.kind === 'valid' ? result.brief.email : result.kind).toBe('ana@example.com');
  });

  /** REQ-0145 error: a well-formed address is never refused for being on a personal domain. */
  // @unit[lead-brief-schema]
  it.each(['ana@gmail.com', 'ana@hotmail.com', 'ana@outlook.com', 'ana@yahoo.com.mx', 'ana@icloud.com'])(
    'accepts an email on a personal domain (%s)',
    (email) => {
      expect(checkLeadBrief({ ...BRIEF, email }).result.kind).toBe('valid');
    },
  );

  /**
   * The agreed regex /^[^\s@]+@[^\s@]+\.[^\s@]+$/, never Zod's own email(): these match the
   * agreed regex while Zod's email() refuses them (one-letter TLD, consecutive dots, non-ASCII).
   */
  // @unit[lead-brief-schema]
  it.each(['ana@example.c', 'ana..lopez@example.com', 'ñandú@ejemplo.mx'])(
    'accepts %j, which the agreed regex accepts, even though Zod email() would refuse it',
    (email) => {
      expect(checkLeadBrief({ ...BRIEF, email }).result.kind).toBe('valid');
    },
  );
});

describe('lead-brief-schema — catalogs (D3, wishes.md)', () => {
  const catalogs: [BriefField, string[]][] = [
    ['projectType', ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other']],
    ['budget', ['lt10k', '10to20k', '20to30k', 'quote']],
    ['timeline', ['urgent', '1to3', '3to6', 'flexible']],
    ['industry', ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other']],
  ];
  const valid = catalogs.flatMap(([field, values]) => values.map((value) => [field, value] as const));

  // @unit[lead-brief-schema]
  it.each(valid)('accepts %s = %j from its catalog', (field, value) => {
    expect(checkLeadBrief({ ...BRIEF, [field]: value }).result.kind).toBe('valid');
  });

  // @unit[lead-brief-schema] @security[input-validation]
  it.each([
    ['projectType', 'crypto'],
    ['budget', '100k'],
    ['timeline', 'yesterday'],
    ['industry', 'mining'],
    ['projectType', "landing' OR '1'='1"],
  ] as [BriefField, string][])('refuses %s = %j, a value outside its catalog', (field, value) => {
    expect(invalidFields({ ...BRIEF, [field]: value })).toEqual([field]);
  });

  // @unit[lead-brief-schema]
  it('trims a catalog value before the check: "  webapp " is valid as webapp', () => {
    const { result } = checkLeadBrief({ ...BRIEF, projectType: '  webapp ' });
    expect(result.kind === 'valid' ? result.brief.projectType : result.kind).toBe('webapp');
  });
});

describe('lead-brief-schema — shape of the payload (REQ-0200, strict object)', () => {
  // @unit[lead-brief-schema] @security[input-validation]
  it.each(FIELDS)('refuses a payload without %s, naming that field', (field) => {
    const missing: Record<string, unknown> = { ...BRIEF };
    delete missing[field];
    expect(invalidFields(missing)).toEqual([field]);
  });

  // @unit[lead-brief-schema] @security[input-validation]
  it.each([
    ['a number', 5255],
    ['null', null],
    ['an object', { first: 'Ana' }],
    ['an array', ['Ana']],
    ['a boolean', true],
  ])('refuses a value that is not a string (%s), naming its field', (_label, value) => {
    expect(invalidFields({ ...BRIEF, company: value })).toEqual(['company']);
  });

  /** An unknown key never crosses the boundary, and its name — the client's text — is never echoed. */
  // @unit[lead-brief-schema] @security[input-validation]
  it('refuses an unknown key as an invalid brief with no field name of its own', () => {
    expect(checkLeadBrief({ ...BRIEF, '<script>x</script>': 'y' }).result).toEqual({ kind: 'invalid', fields: [] });
  });

  /** D8: the correlation id is the server's; a client-sent one is refused by the strict schema. */
  // @unit[lead-brief-schema] @security[input-validation]
  it('refuses a client-sent correlation_id (D8)', () => {
    const { result } = checkLeadBrief({ ...BRIEF, correlation_id: '00000000-0000-0000-0000-000000000000' });
    expect(result.kind).toBe('invalid');
  });

  /** The delivery adds `secret` itself (ADR-0013); a client can never supply one. */
  // @unit[lead-brief-schema] @security[input-validation]
  it('refuses a client-sent secret key', () => {
    expect(checkLeadBrief({ ...BRIEF, secret: 'guess' }).result.kind).toBe('invalid');
  });

  // @unit[lead-brief-schema] @security[input-validation]
  it('refuses a __proto__ key parsed from JSON as an unknown key', () => {
    const parsed = JSON.parse(`{"__proto__":{"admin":true},${JSON.stringify(BRIEF).slice(1)}`) as unknown;
    expect(checkLeadBrief(parsed).result.kind).toBe('invalid');
  });

  // @unit[lead-brief-schema] @security[input-validation]
  it.each([
    ['null', null],
    ['an array', [BRIEF]],
    ['a string', JSON.stringify(BRIEF)],
    ['a number', 9],
  ])('refuses a JSON value that is not an object (%s)', (_label, json) => {
    expect(checkLeadBrief(json).result.kind).toBe('invalid');
  });
});

describe('lead-brief-schema — invalid field count (range 0..9)', () => {
  // @unit[lead-brief-schema]
  it('counts one invalid field', () => {
    expect(checkLeadBrief({ ...BRIEF, email: 'nope' }).invalidFieldCount).toBe(1);
  });

  // @unit[lead-brief-schema]
  it('reaches the maximum, 9, when every field is invalid, and names all nine', () => {
    const allWrong = Object.fromEntries(FIELDS.map((field) => [field, 0]));
    const check = checkLeadBrief(allWrong);
    expect([check.invalidFieldCount, invalidFields(allWrong)]).toEqual([9, [...FIELDS].sort()]);
  });

  /** Just outside the range: an extra unknown key adds no tenth name and no tenth count. */
  // @unit[lead-brief-schema]
  it('never counts more than 9: nine invalid fields plus an unknown key still count 9', () => {
    const allWrong = { ...Object.fromEntries(FIELDS.map((field) => [field, 0])), extra: 'x' };
    expect(checkLeadBrief(allWrong).invalidFieldCount).toBe(9);
  });
});

describe('lead-brief-schema — a refusal never echoes the input (threat lead-request I)', () => {
  // @unit[lead-brief-schema] @security[input-validation]
  it('lists only field names, never a value or a Zod message', () => {
    const check = checkLeadBrief({ ...BRIEF, email: 'CANARY-EMAIL-9d1c', name: '' });
    const echoed = /CANARY|Invalid |Too small|Required|expected /.test(JSON.stringify(check));
    expect([check.result.kind, echoed]).toEqual(['invalid', false]);
  });

  // @unit[lead-brief-schema] @security[input-validation]
  it('names only fields of the closed set of nine', () => {
    const { result } = checkLeadBrief({ ...BRIEF, email: 'x', budget: 'y', unknownField: 'z' });
    const names = result.kind === 'invalid' ? result.fields : [];
    const closed = names.every((name) => FIELDS.includes(name));
    expect([result.kind, names.length > 0, closed]).toEqual(['invalid', true, true]);
  });
});
