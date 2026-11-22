import { describe, it, expect, beforeAll } from 'vitest';
import { connect, call, SHARES } from './helpers.js';
import { loadSkills, section } from '../src/skill.js';

describe('the local server', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: true }); });

    it('lists exactly these tools', async () => {
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name).sort()).toEqual([
            'elicit_export_html', 'elicit_keywords', 'elicit_read_doc', 'elicit_render',
            'elicit_search_docs', 'elicit_simulate', 'elicit_skill', 'elicit_validate', 'show',
        ]);
    });

    it('spells the spec out once, on elicit_validate', async () => {
        const { tools } = await client.listTools();
        const desc = (n) => tools.find((t) => t.name === n).inputSchema.properties.spec.description;
        expect(desc('elicit_validate')).toMatch(/compile\(\)/);
        expect(desc('elicit_render')).toBe('A JSON spec, as on elicit_validate.');
        expect(tools.find((t) => t.name === 'elicit_validate').inputSchema.properties.code).toBeTruthy();
    });

    it('serves the skill as a tool, a resource and a prompt, with the same text', async () => {
        const skill = loadSkills().elicit;
        const { text } = await call(client, 'elicit_skill');
        expect(text).toBe(skill);
        const res = await client.readResource({ uri: 'elicitjs://skill/elicit' });
        expect(res.contents[0].text).toBe(skill);
        const prompt = await client.getPrompt({ name: 'author_elicit_chart', arguments: { goal: 'a forecast' } });
        expect(prompt.messages[0].content.resource.text).toBe(skill);
        expect(prompt.messages[1].content.text).toMatch(/a forecast/);
    });

    it('returns one section of the skill, and lists the headings for an unknown one', async () => {
        const { text } = await call(client, 'elicit_skill', { section: 'widgets' });
        expect(text.startsWith('## Widgets')).toBe(true);
        expect(text).not.toMatch(/## Code/);
        const miss = await call(client, 'elicit_skill', { section: 'nope' });
        expect(miss.result.isError).toBe(true);
        expect(miss.text).toMatch(/Sections: .*Widgets/);
    });

    it('matches a section by prefix or by its words', () => {
        const skill = loadSkills().elicit;
        expect(section(skill, 'expressions')).toMatch(/^## Expressions and functions/);
        expect(section(skill, 'functions expressions')).toMatch(/^## Expressions and functions/);
    });

    it('asks for a spec when a spec tool gets none', async () => {
        const { result, text } = await call(client, 'elicit_validate', {});
        expect(result.isError).toBe(true);
        expect(text).toMatch(/Pass the chart as `spec`/);
    });

    it('refuses spec and code together', async () => {
        const { result, text } = await call(client, 'elicit_validate', { spec: SHARES, code: 'mount(1)' });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/not both/);
    });

    it('lists the docs pages as resources', async () => {
        const { resources } = await client.listResources();
        expect(resources.some((r) => r.uri === 'elicitjs://skill/elicit')).toBe(true);
        expect(resources.filter((r) => r.uri.startsWith('elicitjs://docs/')).length).toBeGreaterThan(20);
    });
});

describe('a server that is not local', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: false }); });

    it('has no code input and no tool that writes a file', async () => {
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name)).not.toContain('elicit_export_html');
        for (const t of tools) {
            expect(t.inputSchema.properties?.code).toBeUndefined();
            expect(t.inputSchema.properties?.file).toBeUndefined();
        }
    });

    it('ignores code, so a call with only code asks for a spec', async () => {
        const { result, text } = await call(client, 'elicit_validate', { code: 'mount(document.body)' });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/Pass the chart as `spec` \(JSON\)\.$/);
    });

    it('still validates a JSON spec', async () => {
        const { text } = await call(client, 'elicit_validate', { spec: SHARES });
        expect(text.startsWith('Nothing to fix')).toBe(true);
    });
});
