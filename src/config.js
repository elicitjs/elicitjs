// config.js — where the library and its docs live.
//
// The server reads the library's WORKING COPY (its `src/`), not a published
// package, so what it validates is what you are editing. Both paths default to
// the sibling folders of this repo and can be overridden by environment
// variables in the MCP client config.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const parent = path.resolve(here, '..', '..');

export const LIB_PATH = path.resolve(process.env.ELICITJS_PATH || path.join(parent, 'elicitjs'));
export const DOCS_PATH = path.resolve(process.env.ELICITJS_DOCS_PATH || path.join(parent, 'elicitjs-docs'));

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

export const DOCS_SITE = 'https://elicitjs.github.io';

export function libVersion() {
    try {
        return JSON.parse(fs.readFileSync(path.join(LIB_PATH, 'package.json'), 'utf8')).version;
    } catch {
        return null;
    }
}

export function hasDocs() {
    return fs.existsSync(path.join(DOCS_PATH, 'app'));
}

export function checkLibrary() {
    const entry = path.join(LIB_PATH, 'src', 'index.js');
    if (!fs.existsSync(entry)) {
        throw new Error(
            `ElicitJS not found at ${LIB_PATH}. Set ELICITJS_PATH to the library's folder (the one holding src/index.js).`,
        );
    }
    return entry;
}

/** Resolve an output path: absolute stays put, a bare name goes under OUT_DIR. */
export function resolveOut(file, ext) {
    let p = file || `chart-${Date.now()}${ext}`;
    if (!path.extname(p)) p += ext;
    p = path.isAbsolute(p) ? p : path.join(OUT_DIR, p);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    return p;
}
