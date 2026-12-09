// @unit[faq-accordion] @sdoc[REQ-0228] @sdoc[REQ-0244] @sdoc[REQ-0251] @sdoc[REQ-0252] @sdoc[REQ-0253] @sdoc[REQ-0254]
// @sdoc[REQ-0255]
// Renders the frequently asked questions as an accordion with at most one question open, the first open at
// load (docs/design/frontend.md, faq-accordion). Its state is local: opening questions changes nothing of the
// inquiry (REQ-0244). The texts are fixed and independent of any captured value (REQ-0254).
import { useState, type ReactElement } from 'react';

export interface FaqItem {
  question: string;
  answer: string;
}

/** REQ-0253 (questions 1 to 5) and REQ-0254 (question 6), as approved, in order. */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the items with FaqAccordion
export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: '¿Cómo funciona la captura por voz?',
    answer:
      'Pulsa el micrófono y habla. El asistente, basado en Gemini Live, completa el formulario mientras conversas. Si ya escribiste un dato, te pregunta antes de cambiarlo.',
  },
  {
    question: '¿Puedo completar la consulta sin usar la voz?',
    answer: 'Sí. El formulario funciona completo sin micrófono y sin crear una cuenta.',
  },
  {
    question: '¿Cómo se protegen mis datos?',
    answer:
      'La consulta viaja cifrada por HTTPS y los registros técnicos no incluyen tus datos personales. Si usas la voz, el audio va directamente a Gemini con una credencial temporal de un solo uso.',
  },
  {
    question: '¿A dónde llega mi consulta?',
    answer:
      'Al registro comercial de TBO, después de que la revisas y la confirmas. El sitio no tiene una base de datos propia.',
  },
  {
    question: '¿Funciona en el móvil?',
    answer: 'Sí, el diseño se adapta a móvil y escritorio. Si el micrófono no está disponible, puedes escribir.',
  },
  {
    question: '¿Qué proyectos hace TBO?',
    answer:
      'Landing pages, e-commerce, aplicaciones web, rediseños o migraciones y automatización con IA. Si tu proyecto es otro, cuéntanoslo y lo evaluamos.',
  },
];

/** The open question after `pressed` is pressed with `open` open; a question outside 0..5 is refused. */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the rule with FaqAccordion
export function nextOpenQuestion(open: number | null, pressed: number): number | null {
  if (!Number.isInteger(pressed) || pressed < 0 || pressed >= FAQ_ITEMS.length) {
    throw new RangeError(`pressed question ${pressed} is outside 0..${FAQ_ITEMS.length - 1}`);
  }
  return open === pressed ? null : pressed;
}

export function FaqAccordion({ still }: { still: boolean }): ReactElement {
  const [open, setOpen] = useState<number | null>(0);
  // REQ-0228: with reduced motion the answer opens without a transition.
  const motion = still ? '' : ' transition-all duration-300';
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-24">
      <h2 className="mb-10 text-center text-3xl font-semibold">Preguntas frecuentes</h2>
      <div className="space-y-3">
        {FAQ_ITEMS.map((item, index) => {
          const expanded = open === index;
          return (
            <div key={item.question} className="rounded-[28px] border border-white/10 bg-white/5 backdrop-blur-md">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`faq-answer-${index}`}
                className="w-full rounded-[28px] px-6 py-4 text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                onClick={() => setOpen((current) => nextOpenQuestion(current, index))}
              >
                {item.question}
              </button>
              {expanded && (
                <p id={`faq-answer-${index}`} className={`px-6 pb-5 text-sm opacity-80${motion}`}>
                  {item.answer}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
