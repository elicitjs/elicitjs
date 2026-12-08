// docs-hash.js — one hash over the docs sources the index is built from.
//
// build-docs-index.js stores it in the index as `sourceHash`; test/docs.test.js
// computes it again and compares, so the index is known to match the docs by
// content, whatever the file times say.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Every page (`*.mdx`) and example (`*.txt`) under a docs `app` directory, sorted. */
function sources(dir, out = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) sources(p, out);
        else if (/\.(mdx|txt)$/.test(ent.name)) out.push(p);
    }
    return out;
}

/**
 * @param {string} appDir the docs `app` directory
 * @returns {string} a sha256 of each source's path and text (line endings as LF)
 */
export function docsHash(appDir) {
    const hash = crypto.createHash('sha256');
    const files = sources(appDir).map((p) => [path.relative(appDir, p).split(path.sep).join('/'), p]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [rel, p] of files) {
        hash.update(rel + '\0');
        hash.update(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') + '\0');
    }
    return hash.digest('hex');
}
