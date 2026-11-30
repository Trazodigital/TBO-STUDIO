// @unit[field-catalog] @sdoc[REQ-0052] @sdoc[REQ-0059] @sdoc[REQ-0039]
// Defines the nine brief fields once — order, kind, required, length limits, the four code
// catalogs with their Spanish labels, the email pattern and the llenar_campo declaration
// (docs/design/frontend.md, field-catalog). Plain data: no React and no browser API.
//
// Assumption (coder): the design places this module at src/shared/field-catalog.ts so that
// token-issuer and lead-submitter import it; a file there would lie outside every component's
// folder (construct_units_skill R1, R4), so it stays here and the move is left to the design.
import { Type, type FunctionDeclaration } from '@google/genai';

export type FieldKey =
  'name' | 'phone' | 'company' | 'email' | 'projectType' | 'budget' | 'timeline' | 'industry' | 'message';

export type FieldKind = 'text' | 'email' | 'catalog' | 'multiline';

export interface CatalogOption {
  readonly code: string;
  readonly label: string;
}

export interface FieldDefinition {
  readonly key: FieldKey;
  readonly kind: FieldKind;
  readonly required: boolean;
  /** Length limit in UTF-16 code units (ADR-0016); null for a catalog field. */
  readonly maxLength: number | null;
  /** The catalog's options in order; empty for a field that is not a catalog. */
  readonly options: readonly CatalogOption[];
}

const NO_OPTIONS: readonly CatalogOption[] = Object.freeze([]);

function text(key: FieldKey, kind: FieldKind, required: boolean, maxLength: number): FieldDefinition {
  return Object.freeze({ key, kind, required, maxLength, options: NO_OPTIONS });
}

function catalog(key: FieldKey, options: [string, string][]): FieldDefinition {
  return Object.freeze({
    key,
    kind: 'catalog',
    required: false,
    maxLength: null,
    options: Object.freeze(options.map(([code, label]) => Object.freeze({ code, label }))),
  });
}

/** The nine fields in the brief's order (REQ-0059); limits from ADR-0016, catalogs from REQ-0052. */
export const fields: readonly FieldDefinition[] = Object.freeze([
  text('name', 'text', true, 120),
  text('phone', 'text', false, 40),
  text('company', 'text', false, 120),
  text('email', 'email', true, 254),
  catalog('projectType', [
    ['landing', 'Landing Page'],
    ['ecommerce', 'E-commerce'],
    ['webapp', 'Aplicación Web'],
    ['redesign', 'Rediseño / Migración'],
    ['automation', 'Automatización con IA'],
    ['other', 'Otro'],
  ]),
  catalog('budget', [
    ['lt10k', 'Menos de $10,000 MXN'],
    ['10to20k', '$10,000 – $20,000 MXN'],
    ['20to30k', '$20,000 – $30,000 MXN'],
    ['quote', 'Prefiero cotizar'],
  ]),
  catalog('timeline', [
    ['urgent', 'Urgente (menos de 1 mes)'],
    ['1to3', '1 – 3 meses'],
    ['3to6', '3 – 6 meses'],
    ['flexible', 'Sin fecha definida'],
  ]),
  catalog('industry', [
    ['retail', 'Retail / E-commerce'],
    ['health', 'Salud'],
    ['education', 'Educación'],
    ['realestate', 'Bienes Raíces'],
    ['tech', 'Tecnología / SaaS'],
    ['services', 'Servicios Profesionales'],
    ['other', 'Otro'],
  ]),
  text('message', 'multiline', false, 4000),
]);

/** The agreed email pattern (REQ-0039), applied after trim(), case kept. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function valorDescription(): string {
  const catalogs = fields
    .filter((definition) => definition.kind === 'catalog')
    .map((definition) => `${definition.key}: ${definition.options.map((option) => option.code).join(', ')}`);
  return `The value for the field. For a catalog field, exactly one of its codes — ${catalogs.join('; ')}.`;
}

/** D1: llenar_campo(campo, valor), built from `fields` so it never names a field the catalog lacks. */
export const llenarCampoDeclaration: FunctionDeclaration = {
  name: 'llenar_campo',
  description: 'Proposes a value for one field of the project brief.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      campo: {
        type: Type.STRING,
        enum: fields.map((definition) => definition.key),
        description: 'The key of the field.',
      },
      valor: { type: Type.STRING, description: valorDescription() },
    },
    required: ['campo', 'valor'],
  },
};
