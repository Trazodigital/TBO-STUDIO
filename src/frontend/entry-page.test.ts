// @unit[capture-app]
// @problem[39]
// Reproduces problem #39: the landing cannot be built or opened in a browser because the frontend's
// entry page, index.html at the product root, is missing. Requirements: REQ-0030, REQ-0131 (the
// landing opens on the contact step), which a visitor reaches only through the page that loads the
// composition root src/main.tsx, which mounts capture-app on the element `root`.
//
// Assumptions: the test runs the product's declared build (`vite build`, stack area build) through
// Vite's own build API, in process, with the product root as its root and the product's Vite config
// file when there is one; the output is kept in memory (`write: false`) in place of a temporary folder,
// so nothing is written to disk. The composition root src/main.tsx is replaced by a double that records
// that the page asked for /src/main.tsx, so the test judges the entry page and the build, not the whole
// application graph (the units' own tests do), and stays near the unit time budget. The built page's
// module script must load the chunk that holds that double's code, so "loads src/main.tsx" is shown
// on the built output itself; its src is compared by its ending, whatever base the Vite config sets.
import { fileURLToPath } from 'node:url';
import { build, type Plugin, type Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

const productRoot = fileURLToPath(new URL('../../', import.meta.url));
const ENTRY_DOUBLE_ID = '\0tbo-main-double';

function mainDouble(requested: string[]): Plugin {
  return {
    name: 'tbo-main-double',
    enforce: 'pre',
    resolveId: (source: string) => {
      if (!source.endsWith('/src/main.tsx')) return null;
      requested.push(source);
      return ENTRY_DOUBLE_ID;
    },
    load: (id: string) => (id === ENTRY_DOUBLE_ID ? 'globalThis.tboMainDouble = true;\n' : null),
  };
}

function outputsOf(result: Awaited<ReturnType<typeof build>>): Rollup.RollupOutput[] {
  if (Array.isArray(result)) return result;
  if ('output' in result) return [result];
  return [];
}

describe('entry page (problem #39)', () => {
  it('builds a landing page that holds the root element and loads src/main.tsx as a module script', async () => {
    const requested: string[] = [];

    const result = await build({
      root: productRoot,
      logLevel: 'silent',
      plugins: [mainDouble(requested)],
      build: { write: false, minify: false, sourcemap: false, reportCompressedSize: false, copyPublicDir: false },
    });

    const page = outputsOf(result)
      .flatMap((output) => output.output)
      .find((item) => item.fileName === 'index.html');
    const html = page?.type === 'asset' && typeof page.source === 'string' ? page.source : '';
    const moduleScript = /<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=)[^>]*>/;
    const entryChunk = outputsOf(result)
      .flatMap((output) => output.output)
      .find((item): item is Rollup.OutputChunk => item.type === 'chunk' && item.code.includes('tboMainDouble'));
    const entryFile = `/${entryChunk?.fileName ?? 'no chunk built from src/main.tsx'}`;
    const scriptSrc = /<script\b(?=[^>]*\btype=["']module["'])[^>]*\bsrc=["']([^"']+)["']/.exec(html)?.[1] ?? '';
    expect(requested.length).toBeGreaterThan(0);
    expect(html).toMatch(/\bid=["']root["']/);
    expect(html).toMatch(moduleScript);
    expect(scriptSrc.slice(-entryFile.length)).toBe(entryFile);
  });
});
