/**
 * What the validation scenarios share: the staging address, the visitor's way
 * through the page in the customer's words, and the staging test sheet. It
 * names no wish, so it is a helper, not a scenario.
 *
 * Everything here reaches the product from outside: the page at
 * TBO_STAGING_URL, its two HTTP endpoints and the test sheet the staging
 * webhook writes to. No product code is imported.
 *
 * The words below are the ones the wishes and the approved diagrams give
 * (DATOS DE CONTACTO, Continuar, Requerido, Email inválido, TU BRIEF,
 * ENVIAR SOLICITUD, Sin especificar...). Where they give none — the labels of
 * the contact inputs, the microphone button, the way back to capture — the
 * pattern is an assumption, kept here in one place.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };

/** The address of the release deployed to staging, or a clear failure. */
export function stagingUrl(): string {
  const url = process.env.TBO_STAGING_URL;
  if (!url) {
    throw new Error(
      'TBO_STAGING_URL is not set: give the address of the release deployed to staging ' +
        '(the Vercel Preview URL), e.g. TBO_STAGING_URL=https://<preview>.vercel.app',
    );
  }
  return url.replace(/\/+$/, '');
}

/** Every scenario fails at once, and says why, when the staging address is missing. */
export const test = base.extend<{ staging: string }>({
  staging: [
    // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take their dependencies by destructuring
    async ({}, use) => {
      await use(stagingUrl());
    },
    { auto: true },
  ],
});

/** The customer's closed catalogs, in the order the page offers them (docs/wishes.md). */
export const catalogs = [
  ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other'],
  ['lt10k', '10to20k', '20to30k', 'quote'],
  ['urgent', '1to3', '3to6', 'flexible'],
  ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other'],
] as const;

export const words = {
  contactBlock: 'DATOS DE CONTACTO',
  projectBlock: 'DETALLES DEL PROYECTO',
  required: 'Requerido',
  invalidEmail: 'Email inválido',
  notSpecified: 'Sin especificar',
  brief: 'TU BRIEF',
  messageQuestion: /algo más que quieras contarnos|mensaje/i,
  accepted: /solicitud aceptada|recibimos tu solicitud/i,
};

export const field = {
  name: (page: Page) => page.getByRole('textbox', { name: /nombre/i }),
  phone: (page: Page) => page.getByRole('textbox', { name: /tel[eé]fono/i }),
  company: (page: Page) => page.getByRole('textbox', { name: /empresa|compañ[ií]a/i }),
  email: (page: Page) => page.getByRole('textbox', { name: /correo/i }),
  message: (page: Page) => page.getByRole('textbox', { name: words.messageQuestion }),
};

export const action = {
  continue: (page: Page) => page.getByRole('button', { name: /^continuar$/i }),
  skip: (page: Page) => page.getByRole('button', { name: /prefiero no decir|siguiente/i }),
  send: (page: Page) => page.getByRole('button', { name: /enviar solicitud/i }),
  microphone: (page: Page) => page.locator('#captura').getByRole('button', { name: /micr[oó]fono|voz/i }),
  backToCapture: (page: Page) => page.getByRole('button', { name: /corregir|volver|editar/i }),
  reviewAgain: (page: Page) => page.getByRole('button', { name: /revisar|continuar/i }),
};

/**
 * The landing around the inquiry (change request 44). The section addresses,
 * the panels' words, the navbar's words, the two GitHub addresses and the voice
 * panel's states are the ones the wishes and the presentacion and voz-inicio
 * diagrams give. Assumptions, kept here: each narrative panel is a <section>;
 * the menu and hamburger button is named MENU (or Menú / abrir menú); the voice
 * panel is the smallest block that holds the microphone button and its state.
 */
export const landing = {
  sections: ['#inicio', '#captura', '#ventajas', '#preguntas'] as const,
  panels: ['Captura leads en tiempo real', 'ESTA WEB AHORA ESCUCHA.', 'LA VOZ DEL FUTURO, TRABAJANDO HOY.'] as const,
  navbar: ['INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS'] as const,
  github: ['https://github.com/Trazodigital', 'https://github.com/MFei8ht'] as const,
  resting: 'MODO REPOSO ACTIVO',
  listening: 'ESCUCHANDO VOZ ACTIVA',
  connecting: /conectando/i,
  background: 'rgb(13, 23, 34)',
  /** The narrative panel that says these words: the innermost section holding them. */
  panel: (page: Page, words: string) => page.locator('section').filter({ hasText: words }).last(),
  menuButton: (page: Page) =>
    page
      .getByRole('button', { name: /^(men[uú]|abrir( el)? men[uú])$/i })
      .filter({ visible: true })
      .first(),
  /** The voice panel in capture: the smallest block with the microphone and its state. */
  voicePanel: (page: Page) =>
    page
      .locator('#captura section, #captura [data-card="voice"]')
      .filter({ hasText: /MODO REPOSO ACTIVO|ESCUCHANDO VOZ ACTIVA|conectando/i })
      .last(),
};

/**
 * The link to a section the visitor can press right now: in the window and not
 * covered by anything else (with the menu open, the menu's own link).
 */
export async function reachableLink(page: Page, section: string): Promise<Locator> {
  const links = page.locator(`a[href="${section}"]`);
  await expect
    .poll(async () => (await reachableIndexes(page, `a[href="${section}"]`)).length, {
      message: `a link to ${section} the visitor can press`,
      timeout: 5_000,
    })
    .toBeGreaterThan(0);
  return links.nth((await reachableIndexes(page, `a[href="${section}"]`))[0]);
}

/** Which of the elements matching the selector the visitor can press right now. */
export function reachableIndexes(page: Page, selector: string): Promise<number[]> {
  return page.evaluate((query) => {
    const found: number[] = [];
    document.querySelectorAll(query).forEach((element, index) => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === element || element.contains(hit))) found.push(index);
    });
    return found;
  }, selector);
}

/** Every running animation or transition on the page, as the browser reports them. */
export function runningAnimations(page: Page): Promise<number> {
  return page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
}

/** How far the page is scrolled, in pixels. */
export function scrolled(page: Page): Promise<number> {
  return page.evaluate(() => Math.round(window.scrollY));
}

export type Visitor = {
  name: string;
  phone: string;
  company: string;
  email: string;
  /** Per question, the option's position in its catalog, or null to skip it. */
  choices: (number | null)[];
  message: string;
};

/** A visitor of its own for one scenario: the e-mail is the marker that finds its row in the sheet. */
export function decoyVisitor(scenario: string, changes: Partial<Visitor> = {}): Visitor {
  const id = `${scenario}-${Date.now()}-${Math.floor(Math.random() * 1000)}`.toLowerCase();
  return {
    name: `Validación ${id}`,
    phone: '+52 55 0000 0000',
    company: `Empresa de prueba ${id}`,
    email: `validacion.${id}@example.com`,
    choices: [0, 3, 3, 4],
    message: `Consulta de validación ${id}`,
    ...changes,
  };
}

export async function openCapture(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText(words.contactBlock)).toBeVisible();
}

export async function giveContact(page: Page, visitor: Visitor): Promise<void> {
  await field.name(page).fill(visitor.name);
  await field.phone(page).fill(visitor.phone);
  await field.company(page).fill(visitor.company);
  await action.continue(page).click();
  await expect(page.getByText(words.projectBlock)).toBeVisible();
}

export async function giveEmail(page: Page, email: string): Promise<void> {
  await field.email(page).fill(email);
  await action.continue(page).click();
  await expect(page.getByRole('combobox')).toBeVisible();
}

/** Answers or skips the four questions; returns the label of each option chosen (null when skipped). */
export async function answerQuestions(page: Page, choices: (number | null)[]): Promise<(string | null)[]> {
  const labels: (string | null)[] = [];
  for (const choice of choices) {
    if (choice === null) {
      await action.skip(page).click();
      labels.push(null);
      continue;
    }
    await page.getByRole('combobox').click();
    const option = page.getByRole('listbox').getByRole('option').nth(choice);
    labels.push((await option.innerText()).trim());
    await option.click();
    await expect(page.getByRole('listbox')).toBeHidden();
  }
  await expect(field.message(page)).toBeVisible();
  return labels;
}

export async function giveMessage(page: Page, message: string): Promise<void> {
  await field.message(page).fill(message);
  await action.continue(page).click();
  await expect(page.getByText(words.brief)).toBeVisible();
}

/** The written path from the first screen to TU BRIEF; returns the labels chosen. */
export async function reachBrief(page: Page, visitor: Visitor): Promise<(string | null)[]> {
  await openCapture(page);
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);
  const labels = await answerQuestions(page, visitor.choices);
  await giveMessage(page, visitor.message);
  return labels;
}

/** Every request the page makes to one of the product's own paths, e.g. /api/lead. */
export function watchRequests(page: Page, path: string): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === path) seen.push(request.method());
  });
  return seen;
}

/** Every voice connection the page opens (the Gemini Live WebSocket). */
export function watchSockets(page: Page): string[] {
  const seen: string[] = [];
  page.on('websocket', (socket) => seen.push(socket.url()));
  return seen;
}

/**
 * The rows of the staging test sheet that hold the marker. The sheet is read as
 * CSV at TBO_STAGING_SHEET_CSV_URL (assumption: the test sheet, which holds only
 * test data, is shared for reading by link, so its CSV export needs no account).
 */
export async function sheetRows(marker: string): Promise<string[]> {
  const url = process.env.TBO_STAGING_SHEET_CSV_URL;
  if (!url) {
    throw new Error(
      'TBO_STAGING_SHEET_CSV_URL is not set: give the CSV export address of the staging test sheet, ' +
        'e.g. https://docs.google.com/spreadsheets/d/<id>/export?format=csv',
    );
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`the staging test sheet answered ${response.status}`);
  return (await response.text()).split(/\r?\n/).filter((line) => line.includes(marker));
}

/** Waits until the visitor's row reaches the test sheet, and returns it. */
export async function deliveredRow(visitor: Visitor): Promise<string> {
  let rows: string[] = [];
  await expect
    .poll(async () => (rows = await sheetRows(visitor.email)).length, {
      message: `a row for ${visitor.email} in the staging test sheet`,
      timeout: 60_000,
      intervals: [2_000, 5_000],
    })
    .toBe(1);
  return rows[0];
}

/** The row names an answer by its catalog code or by the label the visitor saw. */
export function rowHoldsAnswer(row: string, question: number, choice: number, label: string): boolean {
  return row.includes(catalogs[question][choice]) || row.includes(label);
}
