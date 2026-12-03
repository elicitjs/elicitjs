import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Charts the tests open go to a folder of their own, not ~/.elicitjs-mcp.
const charts = fs.mkdtempSync(path.join(os.tmpdir(), 'elicitjs-mcp-charts-'));

export default defineConfig({
    test: {
        include: ['test/**/*.test.js'],
        testTimeout: 60000,
        hookTimeout: 60000,
        env: { ELICITJS_MCP_CHARTS: charts },
    },
});
