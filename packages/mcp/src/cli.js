#!/usr/bin/env node
// cli.js — run the ElicitJS MCP server over stdio.
//
// stdout carries the protocol, so nothing else may write to it: console output
// goes to stderr before anything else is imported.
const toStderr = (...a) => process.stderr.write(a.map(String).join(' ') + '\n');

// `elicitjs-mcp setup [folder]` writes the agent guide into a project and exits.
if (process.argv[2] === 'setup') {
    const { setup } = await import('./setup.js');
    try {
        process.stdout.write(setup(process.argv[3] || '.').join('\n') + '\n');
        process.exit(0);
    } catch (e) {
        toStderr(`elicitjs-mcp setup: ${e.message}`);
        process.exit(1);
    }
}

console.log = console.info = console.debug = toStderr;

const { serveStdio } = await import('@modelcontextprotocol/server/stdio');
const { createServer } = await import('./server.js');
const { closeBrowser } = await import('./browser.js');
const { LIB_DIR, libVersion } = await import('./config.js');

// ELICITJS_MCP_MODE: chat (ask the person in a chat host), build (an agent writes
// ElicitJS into an app) or all (every tool; the default). ELICITJS_MCP_TOOLS=chat,
// the earlier spelling, still means chat.
const mode = process.env.ELICITJS_MCP_MODE || (process.env.ELICITJS_MCP_TOOLS === 'chat' ? 'chat' : 'all');

// serveStdio answers a 2026-07-28 client and a 2025-era one (with `initialize`) alike.
const handle = serveStdio(() => createServer({ local: true, mode }), {
    onerror: (e) => toStderr(`[elicitjs-mcp] ${e && e.message ? e.message : e}`),
});
toStderr(`[elicitjs-mcp] ready (${mode} mode) — elicitjs ${libVersion() || '?'} at ${LIB_DIR}`);

const shutdown = async () => {
    await handle.close().catch(() => {});
    await closeBrowser();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('end', shutdown);
