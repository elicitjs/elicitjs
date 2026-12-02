import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setup, GUIDE } from '../src/setup.js';

const project = (files = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elicitjs-setup-'));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
    return dir;
};
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');

describe('setup', () => {
    it('creates AGENTS.md with the guide between markers', () => {
        const dir = project({ 'package.json': '{"dependencies":{"elicitjs":"^0.4.0-alpha.0"}}' });
        const out = setup(dir);
        expect(out[0]).toMatch(/^created /);
        expect(read(dir, 'AGENTS.md')).toBe(`<!-- elicitjs:start -->\n${GUIDE}\n<!-- elicitjs:end -->\n`);
        expect(out.join('\n')).not.toMatch(/not in package.json/);
    });

    it('appends to an AGENTS.md, then refreshes the same block', () => {
        const dir = project({ 'AGENTS.md': '# Rules\n\nKeep it short.\n' });
        expect(setup(dir)[0]).toMatch(/^appended /);
        expect(setup(dir)[0]).toMatch(/^updated /);
        const text = read(dir, 'AGENTS.md');
        expect(text.startsWith('# Rules\n\nKeep it short.\n\n<!-- elicitjs:start -->')).toBe(true);
        expect(text.match(/elicitjs:start/g)).toHaveLength(1);
    });

    it('writes into CLAUDE.md only when it does not already read AGENTS.md', () => {
        const reads = project({ 'CLAUDE.md': '@AGENTS.md\n' });
        setup(reads);
        expect(read(reads, 'CLAUDE.md')).toBe('@AGENTS.md\n');
        const own = project({ 'CLAUDE.md': '# Notes\n' });
        expect(setup(own)[1]).toMatch(/^appended /);
        expect(read(own, 'CLAUDE.md')).toMatch(/elicitjs:start/);
        setup(own);
        expect(read(own, 'CLAUDE.md').match(/elicitjs:start/g)).toHaveLength(1);
    });

    it('says to install elicitjs when the project lacks it, and refuses a missing folder', () => {
        expect(setup(project()).join('\n')).toMatch(/npm install elicitjs d3/);
        expect(() => setup('/no/such/folder')).toThrow(/No folder/);
    });
});
