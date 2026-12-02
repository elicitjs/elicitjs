// setup.js — `elicitjs-mcp setup [folder]`: point a project's coding agents at the
// elicit skill.
//
// The skill ships inside the elicitjs package, so the block in AGENTS.md is a pointer
// to node_modules, not a copy: it always matches the installed version. The block sits
// between markers, so running setup again refreshes it and leaves the rest alone.
import fs from 'node:fs';
import path from 'node:path';

const START = '<!-- elicitjs:start -->';
const END = '<!-- elicitjs:end -->';
const BLOCK = new RegExp(`${START}[\\s\\S]*?${END}`);

export const GUIDE = `## ElicitJS

This project uses [ElicitJS](https://elicitjs.github.io) to ask people questions with charts they answer by dragging, drawing and clicking. Before writing or changing ElicitJS code, read \`node_modules/elicitjs/skills/elicit/SKILL.md\`, the guide for the installed version, and follow it. The docs are at https://elicitjs.github.io/llms.txt.`;

/** Put the guide in `file` between the markers: replace an earlier block, else append, else create. */
export function upsert(file, guide = GUIDE) {
    const block = `${START}\n${guide.trim()}\n${END}`;
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, `${block}\n`);
        return 'created';
    }
    const text = fs.readFileSync(file, 'utf8');
    if (BLOCK.test(text)) {
        fs.writeFileSync(file, text.replace(BLOCK, () => block));
        return 'updated';
    }
    fs.writeFileSync(file, `${text.trimEnd()}\n\n${block}\n`);
    return 'appended';
}

/**
 * Write the guide into the project's AGENTS.md, and into CLAUDE.md when one exists
 * that does not already read AGENTS.md. Returns the lines to print.
 * @param {string} dir
 */
export function setup(dir) {
    const root = path.resolve(dir);
    if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`No folder at ${root}.`);
    const out = [];
    const rel = (f) => { const r = path.relative(process.cwd(), f); return r && !r.startsWith('..') ? r : f; };
    const agents = path.join(root, 'AGENTS.md');
    out.push(`${upsert(agents)} ${rel(agents)}`);
    const claude = path.join(root, 'CLAUDE.md');
    if (fs.existsSync(claude) && !/AGENTS\.md/.test(fs.readFileSync(claude, 'utf8').replace(BLOCK, ''))) {
        out.push(`${upsert(claude)} ${rel(claude)}`);
    }
    const pkg = path.join(root, 'package.json');
    const deps = fs.existsSync(pkg) ? (() => { const p = JSON.parse(fs.readFileSync(pkg, 'utf8')); return { ...p.dependencies, ...p.devDependencies }; })() : {};
    if (!deps.elicitjs) out.push('', 'elicitjs is not in package.json yet. Install it with the project\'s package manager, for example: npm install elicitjs d3');
    out.push(
        '',
        'To give an agent the ElicitJS tools as well (look up the grammar, check and render a spec):',
        '  Claude Code:  claude mcp add elicitjs-build -e ELICITJS_MCP_MODE=build -- npx -y elicitjs-mcp',
        '  Other hosts:  run "npx -y elicitjs-mcp" with ELICITJS_MCP_MODE=build',
    );
    return out;
}
