import { describe, it, expect, beforeAll } from 'vitest';
import * as A from 'elicitjs/authoring';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { connect, call, SHARES } from './helpers.js';
import { loadSkill, section, headings, SKILL_URI } from '../src/skill.js';
import { instructions } from '../src/server.js';
import { OUT_DIR } from '../src/config.js';
import { WIDGET_PURPOSE, BOARD_DATA } from '../src/recipes.js';

describe('the local server', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: true }); });

    it('lists exactly these tools', async () => {
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name).sort()).toEqual(['ask_with_visual', 'card_sync', 'check_spec', 'elicitjs_docs', 'export_html', 'read_chart', 'update_chart']);
        expect(tools.find((t) => t.name === 'check_spec').inputSchema.properties.code).toBeTruthy();
    });

    it('lists every widget in the instructions: a question widget with its options, a board by its purpose', () => {
        const text = instructions('all');
        for (const [name, opts] of Object.entries(A.WIDGET_OPTIONS)) {
            const line = text.split('\n').find((l) => l.startsWith(`- ${name}: `));
            expect(line, name).toBeTruthy();
            if (BOARD_DATA[name]) { expect(line, name).not.toMatch(/\{/); continue; }
            for (const o of opts.filter((x) => x !== 'stage')) expect(line, `${name}.${o}`).toMatch(new RegExp(`\\b${o}\\b`));
        }
        expect(text).toMatch(/- slider: one number.*\{ domain: \[number, number\]/);
        expect(text.indexOf('1. One value')).toBeLessThan(text.indexOf('2. Something the person builds'));
        expect(text).toContain(SKILL_URI);
        for (const name of Object.keys(A.WIDGET_OPTIONS)) expect(WIDGET_PURPOSE[name], `a purpose for ${name} in src/recipes.js`).toBeTruthy();
    });

    it('serves the skill through the Skills extension, verified', async () => {
        const skills = new SkillsClient(client);
        expect(skills.supported).toBe(true);
        const { skills: list } = await skills.list();
        expect(list.map((s) => s.uri)).toEqual([SKILL_URI]);
        expect(list[0].frontmatter.name).toBe('elicit');
        expect(list[0].resources.map((r) => r.uri)).toContain('skill://elicitjs/elicit/references/steps.md');
        const file = await skills.read(list[0]);
        expect(file.verified).toBe(true);
        expect(file.body.trim()).toBe(loadSkill().body.trim());
        const ref = await skills.read(list[0], 'references/steps.md');
        expect(ref.verified).toBe(true);
    });

    it('serves the same skill through lookup and the prompt', async () => {
        const { body, references } = loadSkill();
        expect((await call(client, 'elicitjs_docs', { q: 'guide' })).text).toBe(body);
        expect((await call(client, 'elicitjs_docs', { q: 'steps' })).text).toBe(references.steps);
        const prompt = await client.getPrompt({ name: 'author_elicit_chart', arguments: { goal: 'a forecast' } });
        expect(prompt.messages[0].content.resource.text).toBe(body);
        expect(prompt.messages[1].content.text).toMatch(/a forecast/);
    });

    it('names only examples that exist and that show can draw as they stand', async () => {
        const { getCorpus } = await import('../src/docs.js');
        const { body, references } = loadSkill();
        const ids = [...[body, ...Object.values(references)].join('\n').matchAll(/`(example:[^`]+)`/g)].map((m) => m[1]);
        expect(ids.length).toBeGreaterThan(10);
        for (const id of ids) {
            const ex = getCorpus().examples.get(id);
            expect(ex, id).toBeTruthy();
            expect(ex.json, `${id} has a JSON form`).toBeTruthy();
            expect(JSON.stringify(ex.json), `${id} needs no named function`).not.toMatch(/"fn"/);
            const { result, text } = await call(client, 'ask_with_visual', { spec: ex.json });
            expect(result.isError, `${id}: ${text}`).toBeFalsy();
        }
    }, 60000);

    it('matches a section by its whole heading only, ignoring case', () => {
        const { body } = loadSkill();
        const heading = headings(body).find((h) => h.includes(' '));
        expect(section(body, heading.toLowerCase())).toMatch(new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        expect(section(body, heading.split(' ').at(-1))).toBeNull();
        expect(section(body, heading.slice(0, -1))).toBeNull();
    });

    it('asks for a spec when check gets none', async () => {
        const { result, text } = await call(client, 'check_spec', {});
        expect(result.isError).toBe(true);
        expect(text).toMatch(/Pass the chart as `spec`/);
    });

    it('refuses spec and code together', async () => {
        const { result, text } = await call(client, 'check_spec', { spec: SHARES, code: 'mount(1)' });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/Pass one of `spec`, `specId`/);
    });

    it('lists the docs pages as resources', async () => {
        const { resources } = await client.listResources();
        expect(resources.filter((r) => r.uri.startsWith('elicitjs://docs/')).length).toBeGreaterThan(20);
    });
});

describe('the design prompt', () => {
    it('hands over the guide and the design steps, and leaves check_spec out in chat', async () => {
        for (const [mode, review] of [['all', true], ['chat', false]]) {
            const client = await connect({ mode });
            const { messages } = await client.getPrompt({ name: 'design_elicitation', arguments: { goal: 'a glyph of my week' } });
            expect(messages.slice(1, 4).map((m) => m.content.resource.text)).toEqual(['principles', 'design', 'glyphs'].map((n) => loadSkill().references[n]));
            expect(messages[4].content.text).toMatch(/a glyph of my week/);
            expect(/check_spec/.test(messages[4].content.text)).toBe(review);
        }
    });
});

describe('a server that is not local', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: false }); });

    it('has no code input and no tool that writes a file', async () => {
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name)).not.toContain('export_html');
        for (const t of tools) {
            expect(t.inputSchema.properties?.code).toBeUndefined();
            expect(t.inputSchema.properties?.file).toBeUndefined();
        }
    });

    it('ignores code, so a call with only code asks for a spec', async () => {
        const { result, text } = await call(client, 'check_spec', { code: 'mount(document.body)' });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/Pass the chart as `spec` \(JSON\), or `specId`/);
    });

    it('still checks a JSON spec', async () => {
        const { text } = await call(client, 'check_spec', { spec: SHARES });
        expect(text.startsWith('Nothing to fix')).toBe(true);
    });
});

describe('the modes', () => {
    it('chat: the card tools and elicitjs_docs, named elicitjs, with no check_spec', async () => {
        const client = await connect({ mode: 'chat' });
        expect(client.getServerVersion().name).toBe('elicitjs');
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name).sort()).toEqual(['ask_with_visual', 'card_sync', 'elicitjs_docs', 'read_chart', 'update_chart']);
        expect(instructions('chat')).not.toMatch(/check_spec/);
        const prompt = await client.getPrompt({ name: 'author_elicit_chart', arguments: { goal: 'a diagram' } });
        expect(prompt.messages[1].content.text).toMatch(/using ask_with_visual: a diagram/);
        expect(prompt.messages[1].content.text).not.toMatch(/check_spec/);
    });

    it('build: elicitjs_docs, check_spec and export_html, named elicitjs-build, pointing to the build guide', async () => {
        const client = await connect({ mode: 'build' });
        expect(client.getServerVersion().name).toBe('elicitjs-build');
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name).sort()).toEqual(['check_spec', 'elicitjs_docs', 'export_html']);
        const text = instructions('build');
        expect(text).toContain('First call elicitjs_docs once, with a list.');
        expect(text).toContain('["build", "<widget>"]');
        expect(text).toContain('Otherwise ["guide", "build"]');
        expect(text).not.toMatch(/ask_with_visual/);
        expect((await call(client, 'elicitjs_docs', { q: 'build' })).text).toBe(loadSkill().references.build);
        const design = await client.getPrompt({ name: 'design_elicitation', arguments: { goal: 'a glyph' } });
        expect(design.messages.at(-1).content.text).not.toMatch(/ask_with_visual/);
    });

    it('refuses an unknown mode', async () => {
        const { createServer } = await import('../src/server.js');
        expect(() => createServer({ mode: 'nope' })).toThrow(/Modes: chat, build, all/);
    });
});

// What every turn carries. Raise a limit only on purpose: each token here is paid on every turn.
describe('the token budget', () => {
    // Two descriptions name the output folder: count a typical path, not this checkout's.
    const tokens = (s) => Math.ceil(s.replaceAll(OUT_DIR, '/Users/someone/projects/survey/elicitjs-out').length / 3.6);

    it('keeps the tool definitions and instructions small', async () => {
        // What the model sees: a host keeps an app-only tool (card_sync) for the card.
        const seen = async (o) => (await (await connect(o)).listTools()).tools.filter((t) => !(t._meta?.ui?.visibility || ['model']).every((v) => v === 'app'));
        const all = await seen();
        const chat = await seen({ mode: 'chat' });
        const build = await seen({ mode: 'build' });
        expect(all.map((t) => t.name)).not.toContain('card_sync');
        expect(tokens(JSON.stringify(all))).toBeLessThan(2150);
        expect(tokens(JSON.stringify(chat))).toBeLessThan(1150);
        expect(tokens(JSON.stringify(build))).toBeLessThan(1200);
        // A board widget costs a name and a purpose here, about 10 each; its data and answer
        // are one elicitjs_docs call away. The question widgets keep their options (about 430).
        for (const mode of ['chat', 'build', 'all']) expect(tokens(instructions(mode)), mode).toBeLessThan(900);
    });

    it('keeps the guide and every reference short', () => {
        const { body, references } = loadSkill();
        expect(tokens(body)).toBeLessThan(1800);
        // References load only when the task needs them, so they may be longer than the guide's sections.
        for (const [name, text] of Object.entries(references)) expect(tokens(text), name).toBeLessThan(1100);
    });
});
