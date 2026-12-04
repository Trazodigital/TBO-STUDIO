// @wish[W-12] Hacer llegar al destino comercial únicamente solicitudes validadas por TBO.
import { catalogs, expect, sheetRows, stagingUrl, test } from './support/visitor';

// Requests a browser would never send, posted straight to the product's endpoint.
function brief(marker: string, changes: Record<string, string>) {
  return {
    name: `Validación ${marker}`,
    phone: '',
    company: '',
    email: `validacion.${marker}@example.com`,
    projectType: catalogs[0][0],
    budget: catalogs[1][0],
    timeline: catalogs[2][0],
    industry: catalogs[3][0],
    message: `Consulta inválida ${marker}`,
    ...changes,
  };
}

const invalid: [string, Record<string, string>][] = [
  ['no name', { name: '   ' }],
  ['no e-mail', { email: '' }],
  ['an e-mail that is not one', { email: 'no-es-un-correo' }],
  ['a kind of project outside the catalog', { projectType: 'catering' }],
  ['a budget outside the catalog', { budget: 'un-millon' }],
];

for (const [what, changes] of invalid) {
  test(`a request with ${what} is turned away and never reaches the sheet`, async ({ request }) => {
    const marker = `w12-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const response = await request.post(`${stagingUrl()}/api/lead`, { data: brief(marker, changes) });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);

    await new Promise((resolve) => setTimeout(resolve, 15_000));
    expect(await sheetRows(marker)).toHaveLength(0);
  });
}
