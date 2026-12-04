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
// application graph (the units' own tests do), and stays near the unit time budget. Vite is imported by
// name at run time, so the file typechecks while vite is not declared in package.json; until it can be
// resolved, that import fails, which is red too.
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

interface OutputItem {
  type: 'chunk' | 'asset';
  fileName: string;
  source?: string | Uint8Array;
}

interface BuildOutput {
  output: OutputItem[];
}

interface EntryDouble {
  name: string;
  enforce: 'pre';
  resolveId: (source: string) => string | null;
  load: (id: string) => string | null;
}

type ViteBuild = (config: Record<string, unknown>) => Promise<BuildOutput | BuildOutput[]>;

const productRoot = fileURLToPath(new URL('../../', import.meta.url));
const ENTRY_DOUBLE_ID = '\0tbo-main-double';
const viteModuleName = 'vite';

let build: ViteBuild;

beforeAll(async () => {
  ({ build } = (await import(/* @vite-ignore */ viteModuleName)) as { build: ViteBuild });
});

function mainDouble(requested: string[]): EntryDouble {
  return {
    name: 'tbo-main-double',
    enforce: 'pre',
    resolveId: (source) => {
      if (!source.endsWith('/src/main.tsx')) return null;
      requested.push(source);
      return ENTRY_DOUBLE_ID;
    },
    load: (id) => (id === ENTRY_DOUBLE_ID ? 'globalThis.tboMainDouble = true;\n' : null),
  };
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

    const outputs = Array.isArray(result) ? result : [result];
    const page = outputs.flatMap((output) => output.output).find((item) => item.fileName === 'index.html');
    const html = typeof page?.source === 'string' ? page.source : '';
    const moduleScript = /<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=)[^>]*>/;
    expect(requested.length).toBeGreaterThan(0);
    expect(html).toMatch(/\bid=["']root["']/);
    expect(html).toMatch(moduleScript);
  });
});
