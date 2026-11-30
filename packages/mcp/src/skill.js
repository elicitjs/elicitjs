// skill.js — the elicit skill: skills/elicit/SKILL.md and its reference files.
//
// The folder is the only copy. The server serves it through the MCP Skills
// extension (skill://elicitjs/elicit/…), and through `elicitjs_docs` for hosts without
// it: `elicitjs_docs("guide")` is SKILL.md, `elicitjs_docs("steps")` is references/steps.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILLS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');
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
 * One `##` section by heading. Matches the exact heading, then a unique prefix,
 * then the one heading that holds every word. Returns null when none or several match.
 */
export function section(text, query) {
    const all = headings(text);
    const q = String(query).trim().toLowerCase();
    let hit = all.find((h) => h.toLowerCase() === q);
    if (!hit) {
        const prefix = all.filter((h) => h.toLowerCase().startsWith(q));
        if (prefix.length === 1) hit = prefix[0];
    }
    if (!hit) {
        const words = q.split(/\s+/).filter(Boolean);
        const every = all.filter((h) => words.every((w) => h.toLowerCase().includes(w)));
        if (every.length === 1) hit = every[0];
    }
    if (!hit) return null;
    const start = text.indexOf(`## ${hit}`);
    const next = text.indexOf('\n## ', start + 3);
    return text.slice(start, next < 0 ? undefined : next).trim();
}
