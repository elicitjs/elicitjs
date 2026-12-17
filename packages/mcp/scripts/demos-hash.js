// demos-hash.js — a hash of the docs' MCP demo scenarios.
//
// record-demos.js stores it in recorded.json; test/demos.test.js computes it
// again, so a scenario changed without a new recording fails the tests.
import crypto from 'node:crypto';
import fs from 'node:fs';

/** @param {string} file scenarios.json @returns {string} a sha256 of its text, line endings as LF */
export function scenariosHash(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
}
