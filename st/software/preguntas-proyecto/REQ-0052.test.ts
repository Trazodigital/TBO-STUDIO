/**
 * Software-level test of REQ-0052 (docs/requirements/preguntas-proyecto.md): Las preguntas aceptan exclusivamente sus catálogos aprobados.
 *
 * @sdoc[REQ-0052]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "Its options are shown" needs the open list, which the Node environment cannot render (no
 *   DOM); each label is checked where the visitor sees a confirmed answer: in TU BRIEF.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, CATALOGS, position, results, settle, useProduct } from '../../support/product';

useProduct();

const LABELS: Record<keyof typeof CATALOGS, Record<string, string>> = {
  projectType: {
    landing: 'Landing Page',
    ecommerce: 'E-commerce',
    webapp: 'Aplicación Web',
    redesign: 'Rediseño / Migración',
    automation: 'Automatización con IA',
    other: 'Otro',
  },
  budget: {
    lt10k: 'Menos de $10,000 MXN',
    '10to20k': '$10,000 – $20,000 MXN',
    '20to30k': '$20,000 – $30,000 MXN',
    quote: 'Prefiero cotizar',
  },
  timeline: {
    urgent: 'Urgente (menos de 1 mes)',
    '1to3': '1 – 3 meses',
    '3to6': '3 – 6 meses',
    flexible: 'Sin fecha definida',
  },
  industry: {
    retail: 'Retail / E-commerce',
    health: 'Salud',
    education: 'Educación',
    realestate: 'Bienes Raíces',
    tech: 'Tecnología / SaaS',
    services: 'Servicios Profesionales',
    other: 'Otro',
  },
};

/** The brief's row of one field, as TU BRIEF shows it. */
const briefRow = (page: string, field: keyof typeof CATALOGS) => {
  const name = {
    projectType: 'Tipo de proyecto',
    budget: 'Presupuesto',
    timeline: 'Tiempo de entrega',
    industry: 'Industria',
  }[field];
  return page.match(new RegExp(`<dt>${name}</dt><dd[^>]*>([^<]*)</dd>`))?.[1];
};

/** The label TU BRIEF shows for one code of one question. */
async function shownLabel(field: keyof typeof CATALOGS, code: string) {
  const world = await atQuestions();
  await world.visitor.answerQuestions({
    ...BRIEF,
    projectType: '',
    budget: '',
    timeline: '',
    industry: '',
    [field]: code,
  });
  await world.visitor.type('message', BRIEF.message);
  await world.visitor.review();
  return briefRow(world.page(), field);
}

const shownLabels = async (field: keyof typeof CATALOGS) =>
  Object.fromEntries(await Promise.all(CATALOGS[field].map(async (code) => [code, await shownLabel(field, code)])));

describe('REQ-0052 — the questions accept only their approved catalogs', () => {
  it('happy: a code of the question catalog is accepted exactly', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'webapp');
    expect([world.controller.getState().values.projectType, position(world)]).toEqual(['webapp', 1]);
  });

  it('error: a code off the catalog, chosen or proposed by voice, is refused without altering the form', async () => {
    const world = await atQuestions();
    const before = world.controller.getState().values;
    await world.visitor.choose('projectType', 'Landing Page');
    await world.visitor.choose('projectType', 'lt10k');
    const session = await world.startVoice();
    session.toolCall('call-off', 'projectType', 'website');
    await settle();
    expect([world.controller.getState().values, position(world), results(session)]).toEqual([
      before,
      0,
      [['call-off', 'error']],
    ]);
  });

  it('edge: projectType shows landing, ecommerce, webapp, redesign, automation and other with their agreed labels', async () => {
    expect(await shownLabels('projectType')).toEqual(LABELS.projectType);
  });

  it('edge: budget shows lt10k, 10to20k, 20to30k and quote with their agreed labels', async () => {
    expect(await shownLabels('budget')).toEqual(LABELS.budget);
  });

  it('edge: timeline shows urgent, 1to3, 3to6 and flexible with their agreed labels', async () => {
    expect(await shownLabels('timeline')).toEqual(LABELS.timeline);
  });

  it('edge: industry shows retail, health, education, realestate, tech, services and other with their agreed labels', async () => {
    expect(await shownLabels('industry')).toEqual(LABELS.industry);
  });
});
