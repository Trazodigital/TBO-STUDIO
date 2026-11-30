// @unit[field-catalog]
// Stub of field-catalog (docs/design/frontend.md): the unit's signature and default values, nothing else.
// The design places the module at src/shared/field-catalog.ts; the stub lies in the component's folder
// (enforce_test_first_skill), and the coder may re-export it from src/shared at stage 6.
import type { FunctionDeclaration } from '@google/genai';

export type FieldKey = 'name' | 'phone' | 'company' | 'email' | 'projectType' | 'budget' | 'timeline' | 'industry' | 'message';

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

export const fields: readonly FieldDefinition[] = [];

export const EMAIL_PATTERN: RegExp = null as unknown as RegExp;

export const llenarCampoDeclaration: FunctionDeclaration = {};
