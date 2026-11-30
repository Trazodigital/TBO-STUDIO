// @unit[brief-review] @sdoc[REQ-0059] @sdoc[REQ-0141] @sdoc[REQ-0067] @sdoc[REQ-0070] @sdoc[REQ-0072] @sdoc[REQ-0075]
// Renders the brief and the state of its submission — the nine rows, the send and correct
// actions, the pending wait, the result of the last attempt and the acceptance
// (docs/design/frontend.md, brief-review). Presentational; every value is React text.
import type { ReactElement } from 'react';
import type { FieldDefinition, FieldKey } from './field-catalog';
import type { JourneyState, VisitorAction } from './journey-reducer';
import type { LeadOutcome } from './lead-client';

export interface BriefReviewProps {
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

/**
 * D17 (open copy): what each result may and may not claim. The acceptance claims receipt only,
 * never a follow-up, a quote or a payment (REQ-0128, REQ-0165, REQ-0203); a technical failure
 * never says the brief was not delivered (REQ-0073, REQ-0129).
 */
const RESULTS: Readonly<Record<LeadOutcome['kind'], string>> = {
  accepted: 'Recibimos tu solicitud. El equipo de TBO revisará tu brief.',
  rejected: 'Algunos datos no son válidos. Corrígelos y vuelve a revisar tu brief.',
  failed: 'No pudimos confirmar la recepción de tu solicitud. Puedes enviar el mismo brief de nuevo.',
  timeout: 'No pudimos confirmar la recepción de tu solicitud a tiempo. Puedes enviar el mismo brief de nuevo.',
  network:
    'No pudimos confirmar la recepción de tu solicitud por un problema de conexión. Puedes enviar el mismo brief de nuevo.',
};

/** A catalog field by its label; an empty or blank optional as "Sin especificar" (REQ-0059, REQ-0141). */
function shown(definition: FieldDefinition, value: string): string {
  if (value.trim() === '') return 'Sin especificar';
  if (definition.kind !== 'catalog') return value;
  return definition.options.find((option) => option.code === value)?.label ?? 'Sin especificar';
}

export function BriefReview({ state, fields, onAction }: BriefReviewProps): ReactElement | null {
  const submitting = state.mode === 'submitting';
  const accepted = state.mode === 'accepted';
  const rejected = state.lastOutcome?.kind === 'rejected';
  const result = submitting ? null : state.lastOutcome;

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">TU BRIEF</h2>
      <dl className="space-y-2">
        {fields.map((definition) => (
          <div key={definition.key} className="flex justify-between gap-4 rounded-lg bg-white/5 px-3 py-2 text-sm">
            <dt>{LABELS[definition.key]}</dt>
            <dd className="whitespace-pre-wrap text-right">{shown(definition, state.values[definition.key])}</dd>
          </div>
        ))}
      </dl>

      {submitting && (
        <p role="status" className="text-sm">
          Enviando tu solicitud…
        </p>
      )}
      {result !== null && (
        <p role="status" data-outcome={result.kind} className="text-sm">
          {RESULTS[result.kind]}
        </p>
      )}

      {!accepted && (
        <div className="flex gap-3">
          {/* REQ-0070: after a rejection only the correction is offered; REQ-0067: disabled while submitting. */}
          {!rejected && (
            <button
              type="button"
              disabled={submitting}
              className="rounded-xl bg-white px-6 py-3 font-semibold text-black disabled:opacity-50"
              onClick={() => onAction({ type: 'submit-confirmed' })}
            >
              ENVIAR SOLICITUD
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            className="rounded-xl border border-white/30 px-6 py-3 disabled:opacity-50"
            onClick={() => onAction({ type: 'correction-requested' })}
          >
            Corregir datos
          </button>
        </div>
      )}
    </section>
  );
}
