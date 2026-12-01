// @unit[correction-form] @sdoc[REQ-0060] @sdoc[REQ-0061] @sdoc[REQ-0062] @sdoc[REQ-0140]
// Renders the nine fields at once for direct editing after a return from the brief, with the
// request for a new review (docs/design/frontend.md, correction-form; D5). Presentational; every
// value is React text (threat capture T, E).
import type { ReactElement } from 'react';
import type { FieldDefinition, FieldKey } from './field-catalog';
import { GlassSelect } from './glass-select';
import type { FieldError, JourneyState, VisitorAction } from './journey-reducer';

export interface CorrectionFormProps {
  readonly state: JourneyState;
  readonly fields: readonly FieldDefinition[];
  readonly onAction: (action: VisitorAction) => void;
}

const LABELS: Readonly<Record<FieldKey, string>> = {
  name: 'Nombre',
  phone: 'Teléfono',
  company: 'Empresa',
  email: 'Correo',
  projectType: 'Tipo de proyecto',
  budget: 'Presupuesto',
  timeline: 'Tiempo de entrega',
  industry: 'Industria',
  message: 'Mensaje',
};

const ERRORS: Readonly<Record<FieldError, string>> = {
  required: 'Requerido',
  invalid_email: 'Email inválido',
  off_catalog: 'Opción no válida',
  too_long: 'Demasiado largo',
};

/** The option that sets "" on a catalog field (REQ-0050). */
const NO_ANSWER = { code: '', label: 'Prefiero no decir' } as const;

const INPUT_CLASS = 'w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur';

function Field({
  props,
  definition,
}: {
  readonly props: CorrectionFormProps;
  readonly definition: FieldDefinition;
}): ReactElement {
  const { state, onAction } = props;
  const { key } = definition;
  const error = state.errors[key];
  const onChange = (value: string) => onAction({ type: 'field-typed', field: key, value });
  // ADR-0016: maxLength; REQ-0039: no type="email" and no required.
  const control =
    definition.kind === 'catalog' ? (
      <GlassSelect
        key={key}
        field={key}
        options={[NO_ANSWER, ...definition.options]}
        value={state.values[key]}
        onChoose={(code) => onAction({ type: 'option-chosen', field: key, code })}
      />
    ) : definition.kind === 'multiline' ? (
      <textarea
        id={`tbo-fix-${key}`}
        name={key}
        rows={3}
        maxLength={definition.maxLength ?? undefined}
        value={state.values[key]}
        className={INPUT_CLASS}
        onChange={(event) => onChange(event.target.value)}
      />
    ) : (
      <input
        id={`tbo-fix-${key}`}
        name={key}
        type="text"
        inputMode={key === 'email' ? 'email' : 'text'}
        maxLength={definition.maxLength ?? undefined}
        value={state.values[key]}
        className={INPUT_CLASS}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  return (
    <div>
      <label htmlFor={`tbo-fix-${key}`} className="mb-1 block text-sm">
        {LABELS[key]}
      </label>
      {control}
      {error !== undefined && (
        <p role="alert" className="mt-1 text-sm text-red-300">
          {ERRORS[error]}
        </p>
      )}
    </div>
  );
}

export function CorrectionForm(props: CorrectionFormProps): ReactElement | null {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Corrige tu brief</h2>
      {props.fields.map((definition) => (
        <Field key={definition.key} props={props} definition={definition} />
      ))}
      {/* No form: an edit, or Enter in an input, never asks for the review by itself (REQ-0062). */}
      <button
        type="button"
        className="rounded-xl bg-white px-6 py-3 font-semibold text-black"
        onClick={() => props.onAction({ type: 'review-requested' })}
      >
        Revisar brief
      </button>
    </div>
  );
}
