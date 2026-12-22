import path from 'node:path';
import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// The monorepo root. Needed so Next can follow imports into packages/elicitjs/src.
const workspaceRoot = path.resolve(__dirname, '../..');
const libRoot = path.join(workspaceRoot, 'packages/elicitjs');
const elicitEntry = path.join(libRoot, 'src/index.ts');
// The JSON Schema of a spec, which the playground's editor reads.
const elicitSchema = path.join(libRoot, 'spec.schema.json');
const rawLoader = path.join(__dirname, 'loaders/raw-string-loader.cjs');

// Static export is OPT-IN, via DOCS_EXPORT=1 (see scripts/build-site.mjs).
// It must never be the default: the browser gates need a running server, either
// `next dev` or `next start` on a normal build.
const isExport = process.env.DOCS_EXPORT === '1';
// DOCS_GATE=1: the production build the browser gates run on (scripts/check-changed.mjs).
// It gets its own folder so it never touches .next, which a running `next dev` uses.
const isGate = process.env.DOCS_GATE === '1';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dev only. Keep every compiled page: the default drops a page after 60 s out of
  // the last few, so a gate that tours the routes recompiled each one on every visit.
  onDemandEntries: { maxInactiveAge: 60 * 60 * 1000, pagesBufferLength: 500 },
  // GitHub Pages serves no directory-index rewrites, so every route is emitted as
  // its own `index.html` under a trailing-slash path.
  ...(isExport ? { output: 'export', trailingSlash: true, images: { unoptimized: true } } : {}),
  ...(isGate ? { distDir: '.next-gate' } : {}),
  // Allow importing the library from packages/elicitjs/src
  outputFileTracingRoot: workspaceRoot,
  // Compile it too: it is TypeScript outside this app's folder.
  experimental: { externalDir: true },
  pageExtensions: ['ts', 'tsx', 'mdx'],
  turbopack: {
    root: workspaceRoot,
    resolveAlias: {
      // Relative to this app root — absolute paths break Turbopack
      // ("server relative imports").
      '@elicit': '../../packages/elicitjs/src/index.ts',
      '@elicit-schema': '../../packages/elicitjs/spec.schema.json',
    },
    rules: {
      '*.example.txt': {
        loaders: [rawLoader],
        as: '*.js',
      },
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@elicit': elicitEntry,
      '@elicit-schema': elicitSchema,
    };
    // Plain text chart bodies — never parsed as JS (avoids dev HMR / import.meta in eval strings).
    config.module.rules.unshift({
      test: /\.example\.txt$/,
      type: 'asset/source',
    });
    return config;
  },
  transpilePackages: [],
};

// One plugin, remark-gfm, for the pages' Markdown tables. Turbopack needs plugins
// as serializable strings (the config crosses into Rust), so a plugin is named by
// its package, and a local plugin cannot be passed. Add no plugin that moves ids:
// packages/elicitjs/browser roots its assertions at section ids with DESCENDANT
// selectors (`#band .chart > div`), so an id must sit on an ancestor that CONTAINS
// the charts. rehype-slug would move ids onto the <h2>, silently breaking ~20
// checks. Section ids come from <Section>.
const withMDX = createMDX({ options: { remarkPlugins: [['remark-gfm']] } });

const config = withMDX(nextConfig);

// Re-assert the raw chart-body rules AFTER withMDX, so its merge can never drop them.
// These are load-bearing: every live example is a plain-text `mount(Elicit({…}))`
// body that must never be parsed as a JS module (which would inject dev HMR /
// import.meta into the eval string).
config.turbopack.rules['*.example.txt'] = { loaders: [rawLoader], as: '*.js' };

export default config;
