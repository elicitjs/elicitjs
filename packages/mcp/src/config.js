// config.js — where the library is, and where output files go.
//
// The library is the `elicitjs` dependency. During development it is
// `file:../elicitjs`, the workspace package beside this one, so the tools run what you edit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** The elicitjs package folder (the real path, so its own node_modules resolve). */
export const LIB_DIR = path.dirname(fs.realpathSync(require.resolve('elicitjs/package.json')));

/** The folder of the library's entry: its TypeScript source, src/, in this repo and the
 *  compiled lib/ in the package npm serves. */
export const LIB_ENTRY_DIR = path.dirname(fs.realpathSync(require.resolve('elicitjs')));

/** The text of a declaration file beside the entry: `api` (the public API) or `types`. */
export function libDeclarations(name) {
    const file = [`${name}.ts`, `${name}.d.ts`].map((f) => path.join(LIB_ENTRY_DIR, f)).find((f) => fs.existsSync(f));
    if (!file) throw new Error(`elicitjs has no ${name}.d.ts beside its entry in ${LIB_ENTRY_DIR}`);
    return fs.readFileSync(file, 'utf8');
}

export const DOCS_SITE = 'https://elicitjs.github.io';

export function libVersion() {
    try {
        return JSON.parse(fs.readFileSync(path.join(LIB_DIR, 'package.json'), 'utf8')).version;
    } catch {
        return null;
    }
}

/** Where exported pages and rendered images go when a tool is given a relative
 *  path: ELICITJS_MCP_OUT, else `elicitjs-out/` in the client's working directory
 *  (your project, under Claude Code), else in your home directory when the client
 *  starts servers somewhere unwritable such as `/`. */
export const OUT_DIR = (() => {
    if (process.env.ELICITJS_MCP_OUT) return path.resolve(process.env.ELICITJS_MCP_OUT);
    const cwd = process.cwd();
    try {
        if (cwd !== path.parse(cwd).root) {
            fs.accessSync(cwd, fs.constants.W_OK);
            return path.join(cwd, 'elicitjs-out');
        }
    } catch { /* not writable */ }
    return path.join(os.homedir(), 'elicitjs-out');
})();

/** Resolve an output path: absolute stays put, a bare name goes under OUT_DIR. */
export function resolveOut(file, ext) {
    let p = file || `chart-${Date.now()}${ext}`;
    if (!path.extname(p)) p += ext;
    p = path.isAbsolute(p) ? p : path.join(OUT_DIR, p);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    return p;
}
