// demos.test.js — the docs' MCP demos, recorded from this server by scripts/record-demos.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { scenariosHash } from '../scripts/demos-hash.js';
import { STATUS } from '../scripts/record-demos-status.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'docs', 'app', 'agents', 'mcp', '_demos');
const hasDocs = fs.existsSync(path.join(DIR, 'scenarios.json'));

describe('the docs\' MCP demos', () => {
    it.skipIf(!hasDocs)('are recorded from the current scenarios (run npm run build:mcp)', () => {
        const recorded = JSON.parse(fs.readFileSync(path.join(DIR, 'recorded.json'), 'utf8'));
        expect(recorded.scenariosHash).toBe(scenariosHash(path.join(DIR, 'scenarios.json')));
    });

    // The recording copies the card's status lines; the card must still say them.
    it('quote what the card says', () => {
        const main = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'src', 'main.js'), 'utf8');
        for (const line of Object.values(STATUS)) expect(main.replace(/\\'/g, '\'')).toContain(line);
    });
});
