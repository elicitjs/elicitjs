// The library's source with its types erased, for the tests that read what the code does.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

/** `file` is relative to src/, as in 'plot/bar.ts'. */
export function jsSource(file) {
    const url = new URL(`../src/${file}`, import.meta.url);
    // Erased types leave spaces: `= opts as any;` becomes `= opts       ;`.
    return stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(/[ \t]+(?=[;,)])/g, '');
}
