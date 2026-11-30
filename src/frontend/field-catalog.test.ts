// @unit[field-catalog]
// Unit tests of field-catalog (docs/design/frontend.md), written before the code.
// Requirements: REQ-0052 (the four approved catalogs, code and label), REQ-0053 (order of the
// project questions), REQ-0059 (order of the nine fields), REQ-0039 (the agreed email regex),
// REQ-0050 (optional fields), ADR-0016 (length limits), D1 (llenar_campo from the catalog).
// Interface voice-channel crosses the trust boundary: the declaration never names a field the
// catalog does not have (input-validation).
import { describe, expect, it } from 'vitest';
import { EMAIL_PATTERN, fields, llenarCampoDeclaration, type FieldKey } from './field-catalog';

const ORDER: FieldKey[] = [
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

const CATALOGS: [FieldKey, [string, string][]][] = [
  [
    'projectType',
    [
      ['landing', 'Landing Page'],
      ['ecommerce', 'E-commerce'],
      ['webapp', 'Aplicación Web'],
      ['redesign', 'Rediseño / Migración'],
      ['automation', 'Automatización con IA'],
      ['other', 'Otro'],
    ],
  ],
  [
    'budget',
    [
      ['lt10k', 'Menos de $10,000 MXN'],
      ['10to20k', '$10,000 – $20,000 MXN'],
      ['20to30k', '$20,000 – $30,000 MXN'],
      ['quote', 'Prefiero cotizar'],
    ],
  ],
  [
    'timeline',
    [
      ['urgent', 'Urgente (menos de 1 mes)'],
      ['1to3', '1 – 3 meses'],
      ['3to6', '3 – 6 meses'],
      ['flexible', 'Sin fecha definida'],
    ],
  ],
  [
    'industry',
    [
      ['retail', 'Retail / E-commerce'],
      ['health', 'Salud'],
      ['education', 'Educación'],
      ['realestate', 'Bienes Raíces'],
      ['tech', 'Tecnología / SaaS'],
      ['services', 'Servicios Profesionales'],
      ['other', 'Otro'],
    ],
  ],
];

const field = (key: FieldKey) => fields.find((definition) => definition.key === key);

interface ParameterSchema {
  properties?: Record<string, { type?: string; enum?: string[]; description?: string }>;
  required?: string[];
}

/** Assumption, as token-issuer's tests: the parameters are in `parameters` or `parametersJsonSchema`. */
function parameterSchema(): ParameterSchema {
  const declaration = llenarCampoDeclaration as Record<string, unknown>;
  return (declaration.parameters ?? declaration.parametersJsonSchema ?? {}) as never;
}

describe('field-catalog — the nine fields (REQ-0059, field count 9..9)', () => {
  // @unit[field-catalog]
  it('defines exactly nine fields, the minimum and maximum of the field count', () => {
    expect(fields.length).toBe(9);
  });

  // @unit[field-catalog]
  it('lists them in the agreed order: name, phone, company, email, projectType, budget, timeline, industry, message', () => {
    expect(fields.map((definition) => definition.key)).toEqual(ORDER);
  });

  // @unit[field-catalog]
  it('defines each key once: no tenth field, no duplicate (just outside the count)', () => {
    expect(new Set(fields.map((definition) => definition.key)).size).toBe(9);
  });

  // @unit[field-catalog]
  it('gives each field its kind: text, email, catalog or multiline', () => {
    expect(fields.map((definition) => [definition.key, definition.kind])).toEqual([
      ['name', 'text'],
      ['phone', 'text'],
      ['company', 'text'],
      ['email', 'email'],
      ['projectType', 'catalog'],
      ['budget', 'catalog'],
      ['timeline', 'catalog'],
      ['industry', 'catalog'],
      ['message', 'multiline'],
    ]);
  });

  // @unit[field-catalog]
  it('makes only name and email required (REQ-0031, REQ-0038, REQ-0050)', () => {
    const required = fields.filter((definition) => definition.required).map((definition) => definition.key);
    expect(required).toEqual(['name', 'email']);
  });
});

describe('field-catalog — length limits (ADR-0016, range 40..4000 UTF-16 code units)', () => {
  // @unit[field-catalog]
  it.each([
    ['name', 120],
    ['phone', 40],
    ['company', 120],
    ['email', 254],
    ['message', 4000],
  ] as [FieldKey, number][])('limits %s to %i code units', (key, limit) => {
    expect(field(key)?.maxLength).toBe(limit);
  });

  // @unit[field-catalog]
  it('keeps every text limit within 40..4000: the minimum is phone (40), the maximum is message (4000)', () => {
    const texts = fields.filter((definition) => definition.kind !== 'catalog');
    const limits = texts.map((definition) => definition.maxLength as number);
    expect([limits.length, Math.min(...limits), Math.max(...limits)]).toEqual([5, 40, 4000]);
  });

  /** ADR-0016: the largest valid brief stays under the 32768-byte body limit of ADR-0012. */
  // @unit[field-catalog]
  it('keeps the sum of the text limits at 4534 code units, so a valid brief is never answered 413', () => {
    const sum = fields.reduce((total, definition) => total + (definition.maxLength ?? 0), 0);
    expect(sum).toBe(4534);
  });

  // @unit[field-catalog]
  it.each(['projectType', 'budget', 'timeline', 'industry'] as FieldKey[])(
    'sets no text limit on the catalog field %s',
    (key) => {
      expect([field(key)?.kind, field(key)?.maxLength]).toEqual(['catalog', null]);
    },
  );
});

describe('field-catalog — the four catalogs (REQ-0052, catalog size 4..7)', () => {
  // @unit[field-catalog]
  it.each(CATALOGS)('gives %s its approved codes and labels, in order', (key, options) => {
    expect(field(key)?.options.map((option) => [option.code, option.label])).toEqual(options);
  });

  // @unit[field-catalog]
  it('keeps every catalog size within 4..7: budget and timeline hold 4 (min), industry holds 7 (max)', () => {
    const catalogs = fields.filter((definition) => definition.kind === 'catalog');
    const sizes = catalogs.map((definition) => definition.options.length);
    expect([sizes, Math.min(...sizes), Math.max(...sizes)]).toEqual([[6, 4, 4, 7], 4, 7]);
  });

  // @unit[field-catalog]
  it('gives no options to a field that is not a catalog', () => {
    const withOptions = fields.filter((def) => def.kind !== 'catalog' && def.options.length > 0);
    expect([fields.length, withOptions.length]).toEqual([9, 0]);
  });

  /** REQ-0050: "" is the skipped value; no catalog lists it as a code of its own. */
  // @unit[field-catalog]
  it('never lists the empty string as a catalog code', () => {
    const codes = fields.flatMap((definition) => definition.options.map((option) => option.code));
    expect([codes.length, codes.includes('')]).toEqual([21, false]);
  });
});

describe('field-catalog — the email pattern (REQ-0039)', () => {
  // @unit[field-catalog]
  it('holds the agreed regex /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/ literally', () => {
    expect(EMAIL_PATTERN.source).toBe('^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$');
  });

  // @unit[field-catalog]
  it('has no flags that would change it (no i, g or m)', () => {
    expect(EMAIL_PATTERN.flags).toBe('');
  });
});

describe('field-catalog — the llenar_campo declaration (D1)', () => {
  // @unit[field-catalog] @security[input-validation]
  it('is named llenar_campo', () => {
    expect(llenarCampoDeclaration.name).toBe('llenar_campo');
  });

  // @unit[field-catalog] @security[input-validation]
  it('restricts campo to an enum of exactly the nine field keys, built from the fields', () => {
    const campo = parameterSchema().properties?.campo;
    expect([...(campo?.enum ?? [])].sort()).toEqual([...ORDER].sort());
  });

  // @unit[field-catalog]
  it('declares campo and valor as strings', () => {
    const properties = parameterSchema().properties ?? {};
    const types = [properties.campo?.type, properties.valor?.type].map((type) => String(type).toLowerCase());
    expect(types).toEqual(['string', 'string']);
  });

  // @unit[field-catalog]
  it('requires both campo and valor', () => {
    expect([...(parameterSchema().required ?? [])].sort()).toEqual(['campo', 'valor']);
  });

  /** D1: for a catalog field the value is one of its codes, listed in the description of valor. */
  // @unit[field-catalog]
  it('lists every catalog code in the description of valor', () => {
    const description = parameterSchema().properties?.valor?.description ?? '';
    const codes = CATALOGS.flatMap(([, options]) => options.map(([code]) => code));
    expect(codes.filter((code) => !description.includes(code))).toEqual([]);
  });

  // @unit[field-catalog] @security[input-validation]
  it('declares no parameter beyond campo and valor', () => {
    expect(Object.keys(parameterSchema().properties ?? {}).sort()).toEqual(['campo', 'valor']);
  });
});
