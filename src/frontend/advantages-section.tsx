// @unit[advantages-section] @sdoc[REQ-0228] @sdoc[REQ-0231] @sdoc[REQ-0232] @sdoc[REQ-0248] @sdoc[REQ-0249]
// @sdoc[REQ-0250] @sdoc[REQ-0255]
// Renders the advantages title and its three glass cards, which enter once when the section first comes into
// view (docs/design/frontend.md, advantages-section). Presentational; every text is React text.
//
// Assumption (coder): the entrance is watched with an IntersectionObserver on the section root, disconnected
// once it fires (every browser the product targets has one).
import { BarChart3, Shield, Zap, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

/** The share of the section in view at which the cards enter, once (REQ-0250). */
export const ENTRANCE_THRESHOLD = 0.15;

/** Whether the cards have entered, given if they already had and the share of the section in view (0..1). */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the rule with AdvantagesSection
export function advantagesEntered(alreadyEntered: boolean, shareInView: number): boolean {
  if (!(shareInView >= 0 && shareInView <= 1)) {
    throw new RangeError(`share of the section in view ${shareInView} is outside 0..1`);
  }
  return alreadyEntered || shareInView >= ENTRANCE_THRESHOLD;
}

interface Advantage {
  readonly tag: string;
  readonly title: string;
  readonly text: string;
  readonly Icon: LucideIcon;
  /** D31: the accent of the card's icon. */
  readonly accent: string;
}

/** REQ-0249: the approved text of each card. */
const ADVANTAGES: readonly Advantage[] = [
  {
    tag: 'Velocidad',
    title: 'Escribe o habla',
    text: 'Completa la consulta con el teclado o con la voz. Puedes alternar cuando quieras.',
    Icon: Zap,
    accent: '#0D9488',
  },
  {
    tag: 'Privacidad',
    title: 'Tú decides qué se envía',
    text: 'El micrófono se activa sólo cuando lo pulsas. La consulta llega a TBO sólo cuando la confirmas.',
    Icon: Shield,
    accent: '#06B6D4',
  },
  {
    tag: 'Rendimiento',
    title: 'Todo en un resumen',
    text: 'TBO recibe tu contacto y los detalles del proyecto juntos, listos para revisar.',
    Icon: BarChart3,
    accent: '#3B82F6',
  },
];

export function AdvantagesSection({ still }: { still: boolean }): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);
  // REQ-0228: with reduced motion the cards are visible from the start, with no entrance.
  const shown = entered || still;

  useEffect(() => {
    const element = root.current;
    if (element === null || shown || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry !== undefined && advantagesEntered(false, Math.min(1, entry.intersectionRatio))) {
          setEntered(true);
          observer.disconnect(); // the cards stay visible after: the entrance happens once
        }
      },
      { threshold: [ENTRANCE_THRESHOLD] },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <div ref={root} data-entered={shown} className="mx-auto w-full max-w-6xl px-6 py-24">
      <h2 className="mb-12 text-center text-3xl font-semibold">¿Por qué elegir TBO Studio?</h2>
      <div className="grid gap-6 lg:grid-cols-3">
        {ADVANTAGES.map(({ tag, title, text, Icon, accent }, index) => (
          <article
            key={tag}
            data-card={tag}
            className={`space-y-3 rounded-[28px] border border-white/10 bg-white/5 p-8 backdrop-blur-md ${
              shown ? '' : 'translate-y-6 opacity-0'
            } ${still ? '' : 'transition-all duration-700'}`}
            style={still ? undefined : { transitionDelay: `${index * 120}ms` }}
          >
            <Icon aria-hidden="true" color={accent} size={28} />
            <p className="text-xs tracking-widest" style={{ color: accent }}>
              {tag}
            </p>
            <h3 className="text-xl font-semibold">{title}</h3>
            <p className="text-sm opacity-80">{text}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
