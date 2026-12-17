// skill.js — the elicit skill: SKILL.md and its reference files.
//
// The folder ships in the elicitjs package (`elicitjs/skills/elicit`), so the skill
// always matches the library version the tools run. It is the only copy. The server
// serves it through the MCP Skills extension (skill://elicitjs/elicit/…), and through
// `elicitjs_docs` for hosts without it: `elicitjs_docs("guide")` is SKILL.md, `elicitjs_docs("steps")` is references/steps.md.
import fs from 'node:fs';
import path from 'node:path';
import { LIB_DIR } from './config.js';

export const SKILLS_DIR = path.join(LIB_DIR, 'skills');
export const SKILL_URI = 'skill://elicitjs/elicit/SKILL.md';

const read = (...p) => fs.readFileSync(path.join(SKILLS_DIR, 'elicit', ...p), 'utf8');

/** SKILL.md without its front matter, and each reference by name. */
export function loadSkill() {
    const body = read('SKILL.md').replace(/^---\n[\s\S]*?\n---\n+/, '');
    const dir = path.join(SKILLS_DIR, 'elicit', 'references');
    const references = {};
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
        if (f.endsWith('.md')) references[f.slice(0, -3)] = read('references', f);
    }
    return { body, references };
}

/** The `##` headings of a markdown text. */
export function headings(text) {
    return [...text.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
}

/**
 * One `##` section by its whole heading, ignoring case. A part of a heading matches
 * nothing: "start" is not "Seed, or start neutral". Returns null when none matches.
 */
export function section(text, query) {
    const q = String(query).trim().toLowerCase();
    const hit = headings(text).find((h) => h.toLowerCase() === q);
    if (!hit) return null;
    const start = text.indexOf(`## ${hit}`);
    const next = text.indexOf('\n## ', start + 3);
    return text.slice(start, next < 0 ? undefined : next).trim();
}
