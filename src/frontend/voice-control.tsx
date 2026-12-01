// @unit[voice-control] @sdoc[REQ-0089] @sdoc[REQ-0083] @sdoc[REQ-0086] @sdoc[REQ-0112] @sdoc[REQ-0098] @sdoc[REQ-0116]
// Renders the mic button, the orb and the voice state, the recoverable error of a session that
// failed or was ended by Gemini, and the confirmation of a voice proposal that would replace a
// manual edit (docs/design/frontend.md, voice-control). Presentational; every value is React text.
//
// The orb is thinking-orbs 0.3.1 and the mic icons lucide-react 0.454.0 (stack). Assumption (coder):
// the orb's state is also carried by its wrapper as data-orb, since ThinkingOrb draws on a canvas;
// the theme is pinned to dark, the page's own, so no theme is detected while rendering.
import { Mic, MicOff } from 'lucide-react';
import type { ReactElement } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import type { FieldKey } from './field-catalog';
import type { JourneyState, VisitorAction, VoiceError } from './journey-reducer';

export interface VoiceControlProps {
  readonly state: JourneyState;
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
 * D17 (open copy): voice stopped, the data is kept, the mic can be pressed again. A busy provider
 * is "busy", never a number of sessions (REQ-0086); nothing claims the quota is free (REQ-0113).
 */
function errorText(error: VoiceError): string {
  const kept = 'Tus datos se conservan; puedes presionar el micrófono para intentarlo de nuevo.';
  if (error.cause === 'failure' && error.code === 'provider_busy')
    return `El servicio de voz está ocupado en este momento. ${kept}`;
  return `La voz se detuvo. ${kept}`;
}

export function VoiceControl({ state, onAction }: VoiceControlProps): ReactElement | null {
  const { mode, pendingConflict } = state;
  const listening = mode === 'voice-active';
  const voiceOpen = mode === 'voice-starting' || mode === 'voice-active';
  // REQ-0116, REQ-0155: from review on there is no mic.
  const micShown = mode === 'capture' || voiceOpen;
  const starting = mode === 'voice-starting';
  const orbState = listening ? 'listening' : 'solving';

  return (
    <section className="flex flex-col items-center gap-3">
      <div data-orb={orbState}>
        <ThinkingOrb state={orbState} size={64} theme="dark" aria-hidden="true" />
      </div>
      {listening && <p className="text-xs tracking-widest">ESCUCHANDO VOZ ACTIVA</p>}

      {micShown && (
        // REQ-0083: the press does nothing while voice is starting (the start lock).
        <button
          type="button"
          disabled={starting}
          aria-label={listening ? 'Apagar micrófono' : starting ? 'Conectando micrófono' : 'Activar micrófono'}
          aria-pressed={voiceOpen}
          className="flex items-center gap-2 rounded-full border border-white/30 px-5 py-3 disabled:opacity-50"
          onClick={starting ? undefined : () => onAction({ type: 'mic-pressed' })}
        >
          {listening ? <MicOff aria-hidden="true" size={18} /> : <Mic aria-hidden="true" size={18} />}
          {listening ? 'Apagar voz' : starting ? 'Conectando…' : 'Hablar'}
        </button>
      )}

      {mode === 'capture' && state.voiceError !== null && (
        <p role="alert" data-voice-error={state.voiceError.cause} className="text-center text-sm text-amber-200">
          {errorText(state.voiceError)}
        </p>
      )}

      {voiceOpen && pendingConflict !== null && (
        <div
          role="dialog"
          aria-label="Confirmar propuesta de voz"
          className="space-y-2 rounded-xl border border-white/20 p-4 text-sm"
        >
          <p>La voz propone cambiar {LABELS[pendingConflict.field]}.</p>
          <p>
            Tu dato: <span>{state.values[pendingConflict.field]}</span>
          </p>
          <p>
            Propuesta: <span>{pendingConflict.value}</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              data-choice="accept"
              className="rounded-lg bg-white px-4 py-2 text-black"
              onClick={() => onAction({ type: 'voice-proposal-decided', choice: 'accept' })}
            >
              Usar la propuesta
            </button>
            <button
              type="button"
              data-choice="keep"
              className="rounded-lg border border-white/30 px-4 py-2"
              onClick={() => onAction({ type: 'voice-proposal-decided', choice: 'keep' })}
            >
              Mantener mi dato
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
