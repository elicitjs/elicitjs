// The real stdio entry point, from a client of each protocol era.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js');

async function open(mode, env = {}) {
    const client = new Client({ name: 'test', version: '0.0.0' }, { versionNegotiation: { mode } });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI], env: { ...process.env, ...env }, stderr: 'ignore' }));
    return client;
}

describe('src/cli.js over stdio', () => {
    for (const [label, mode, version] of [['2026-07-28', { pin: '2026-07-28' }, '2026-07-28'], ['a 2025-era client', 'legacy', '2025-11-25']]) {
        it(`serves ${label}: tools, the skill, and a widget in one call`, async () => {
            const client = await open(mode, { ELICITJS_MCP_MODE: 'chat' });
            try {
                expect(client.getNegotiatedProtocolVersion()).toBe(version);
                const { tools } = await client.listTools();
                expect(tools.map((t) => t.name).sort()).toEqual(['ask_with_visual', 'card_sync', 'elicitjs_docs', 'read_chart', 'update_chart']);
                const skills = new SkillsClient(client);
                expect(skills.supported).toBe(true);
                expect((await skills.list()).skills.map((s) => s.frontmatter.name)).toEqual(['elicit']);
                const r = await client.callTool({ name: 'ask_with_visual', arguments: { spec: { widget: { type: 'slider', question: 'How likely?', domain: [0, 100], value: 40 } } } });
                expect(r.isError).toBeFalsy();
                expect(r.content[0].text).toMatch(/^Nothing to fix/);
            } finally {
                await client.close();
            }
        }, 30000);
    }

    it('serves build mode, and still takes the earlier ELICITJS_MCP_TOOLS=chat', async () => {
        const build = await open('legacy', { ELICITJS_MCP_MODE: 'build' });
        try {
            expect(build.getServerVersion().name).toBe('elicitjs-build');
            expect((await build.listTools()).tools.map((t) => t.name).sort()).toEqual(['check_spec', 'elicitjs_docs', 'export_html']);
        } finally {
            await build.close();
        }
        const chat = await open('legacy', { ELICITJS_MCP_TOOLS: 'chat' });
        try {
            expect((await chat.listTools()).tools.map((t) => t.name).sort()).toEqual(['ask_with_visual', 'card_sync', 'elicitjs_docs', 'read_chart', 'update_chart']);
        } finally {
            await chat.close();
        }
    }, 30000);
});
