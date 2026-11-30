// skill.js — the skills in skills/<name>/SKILL.md, read whole or one section at a time.
//
// One file per skill is the only copy. The server serves it three ways: the
// `elicit_skill` tool, the `elicitjs://skill/<name>` resource and a prompt.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');

/** Skill name -> its markdown, without the front matter. */
export function loadSkills() {
    const out = {};
    for (const name of fs.readdirSync(DIR)) {
        const f = path.join(DIR, name, 'SKILL.md');
        if (fs.existsSync(f)) out[name] = fs.readFileSync(f, 'utf8').replace(/^---\n[\s\S]*?\n---\n+/, '');
    }
    return out;
}

/** The `##` headings of a skill. */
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
