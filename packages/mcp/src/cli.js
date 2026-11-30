#!/usr/bin/env node
// cli.js — run the ElicitJS MCP server over stdio.
//
// stdout carries the protocol, so nothing else may write to it: console output
// goes to stderr before anything else is imported.
const toStderr = (...a) => process.stderr.write(a.map(String).join(' ') + '\n');
console.log = console.info = console.debug = toStderr;

const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createServer } = await import('./server.js');
const { closeBrowser } = await import('./browser.js');
const { LIB_DIR, libVersion } = await import('./config.js');

const server = createServer({ local: true });
await server.connect(new StdioServerTransport());
toStderr(`[elicitjs-mcp] ready — elicitjs ${libVersion() || '?'} at ${LIB_DIR}`);

const shutdown = async () => {
    await closeBrowser();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('end', shutdown);
