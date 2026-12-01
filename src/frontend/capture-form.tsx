// @unit[capture-form] @sdoc[REQ-0030] @sdoc[REQ-0035] @sdoc[REQ-0044] @sdoc[REQ-0049] @sdoc[REQ-0050] @sdoc[REQ-0057]
// Renders the progressive capture — the contact fields, the corporate email, the one active
// project question with its skip, the message — and the compact rows of the answers already
// confirmed (docs/design/frontend.md, capture-form). Presentational: the state, the field
// definitions and onAction come from capture-app. Every value is React text (threat capture T, E).
import type { FormEvent, ReactElement } from 'react';
import type { FieldDefinition, FieldKey } from './field-catalog';
import { GlassSelect } from './glass-select';
import { QUESTION_FIELDS, type FieldError, type JourneyState, type VisitorAction } from './journey-reducer';

export interface CaptureFormProps {
  readonly state: JourneyState;
  readonly fields: readonly FieldDefinition[];
  readonly onAction: (action: VisitorAction) => void;
}

/** Labels of the fields; copy no requirement fixes (D17) except the step titles. */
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

/** The value of a compact row is cut at 55 % of the row with an ellipsis; the store keeps it whole. */
const COMPACT_VALUE_STYLE = {
  maxWidth: '55%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

const INPUT_CLASS = 'w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur';
const BUTTON_CLASS = 'rounded-xl bg-white px-6 py-3 font-semibold text-black';

function definitionOf(fields: readonly FieldDefinition[], key: FieldKey): FieldDefinition | undefined {
  return fields.find((definition) => definition.key === key);
}

function ErrorText({ error }: { readonly error: FieldError | undefined }): ReactElement | null {
  return error === undefined ? null : (
    <p role="alert" className="mt-1 text-sm text-red-300">
      {ERRORS[error]}
    </p>
  );
}

function TextInput({ props, field }: { readonly props: CaptureFormProps; readonly field: FieldKey }): ReactElement {
  const { state, fields, onAction } = props;
  // ADR-0016: maxLength; REQ-0039: no type="email" and no required, the browser validates nothing.
  return (
    <div>
      <label htmlFor={`tbo-${field}`} className="mb-1 block text-sm">
        {LABELS[field]}
      </label>
      <input
        id={`tbo-${field}`}
        name={field}
        type="text"
        inputMode={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
        autoComplete={field === 'company' ? 'organization' : field === 'phone' ? 'tel' : field}
        maxLength={definitionOf(fields, field)?.maxLength ?? undefined}
        value={state.values[field]}
        className={INPUT_CLASS}
        onChange={(event) => onAction({ type: 'field-typed', field, value: event.target.value })}
      />
      <ErrorText error={state.errors[field]} />
    </div>
  );
}

/** The confirmed answers stacked above the active question: the email, then each answered question. */
function CompactRows({ props, before }: { readonly props: CaptureFormProps; readonly before: number }): ReactElement {
  const { state, fields } = props;
  const answered = QUESTION_FIELDS.slice(0, before)
    .map((key) => ({
      key,
      label: definitionOf(fields, key)?.options.find((option) => option.code === state.values[key])?.label,
    }))
    .filter((row): row is { key: FieldKey; label: string } => row.label !== undefined); // a skipped question adds no row
  const rows = [{ key: 'email' as FieldKey, label: state.values.email }, ...answered];
  return (
    <div className="space-y-1">
      {rows.map((row) => (
        <div key={row.key} className="flex justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm">
          <span>{LABELS[row.key]}</span>
          <span style={COMPACT_VALUE_STYLE}>{row.label}</span>
        </div>
      ))}
    </div>
  );
}

function Question({ props }: { readonly props: CaptureFormProps }): ReactElement | null {
  const { state, fields, onAction } = props;
  const field = QUESTION_FIELDS[state.questionIndex];
  const definition = field === undefined ? undefined : definitionOf(fields, field);
  if (field === undefined || definition === undefined) return null;
  return (
    <div className="space-y-3">
      <CompactRows props={props} before={state.questionIndex} />
      <p className="text-sm">{LABELS[field]}</p>
      <GlassSelect
        key={field}
        field={field}
        options={definition.options}
        value={state.values[field]}
        onChoose={(code) => onAction({ type: 'option-chosen', field, code })}
      />
      <ErrorText error={state.errors[field]} />
      <button type="button" className="text-sm underline" onClick={() => onAction({ type: 'question-skipped' })}>
        Prefiero no decir / Siguiente
      </button>
    </div>
  );
}

export function CaptureForm(props: CaptureFormProps): ReactElement | null {
  const { state, fields, onAction } = props;
  const step = state.step;
  if (step === 'question') return <Question props={props} />;
  if (step === 'correction') return null; // correction-form renders that step

  // Enter in a contact or email input submits that step only (REQ-0035); on the message it asks for the review.
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onAction(step === 'message' ? { type: 'review-requested' } : { type: 'continue' });
  };

  return (
    <form noValidate className="space-y-4" onSubmit={onSubmit}>
      {step === 'contact' && (
        <>
          <h2 className="text-lg font-semibold">DATOS DE CONTACTO</h2>
          <TextInput props={props} field="name" />
          <TextInput props={props} field="phone" />
          <TextInput props={props} field="company" />
        </>
      )}
      {step === 'email' && (
        <>
          <h2 className="text-lg font-semibold">Correo Corporativo</h2>
          <TextInput props={props} field="email" />
        </>
      )}
      {step === 'message' && (
        <>
          <CompactRows props={props} before={QUESTION_FIELDS.length} />
          <label htmlFor="tbo-message" className="mb-1 block text-sm">
            {LABELS.message}
          </label>
          {/* REQ-0057: Enter inserts a line break; there is no key handler here. */}
          <textarea
            id="tbo-message"
            name="message"
            rows={3}
            maxLength={definitionOf(fields, 'message')?.maxLength ?? undefined}
            value={state.values.message}
            className={INPUT_CLASS}
            onChange={(event) => onAction({ type: 'field-typed', field: 'message', value: event.target.value })}
          />
          <ErrorText error={state.errors.message} />
        </>
      )}
      <button type="submit" className={BUTTON_CLASS}>
        Continuar
      </button>
    </form>
  );
}
