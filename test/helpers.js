// helpers.js — a real MCP client connected to the server in memory.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

export async function connect({ local = true } = {}) {
    const server = createServer({ local });
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
}

/** Call a tool and return its text blocks, joined, plus the raw result. */
export async function call(client, name, args = {}) {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    return { result, text };
}

/** The share-of-100 bar chart from the docs' "with a constraint" example. */
export const SHARES = {
    width: 380, height: 240,
    data: [{ cat: 'A', n: 25 }, { cat: 'B', n: 25 }, { cat: 'C', n: 25 }, { cat: 'D', n: 25 }],
    schema: {
        cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
        n: { type: 'quantitative', domain: [0, 100] },
    },
    constraints: [{ type: 'clamp', min: 0 }, { type: 'maintainSum', total: 100, strategy: 'redistribute' }],
    marks: [{ type: 'barY', channels: { x: { field: 'cat' }, y: { field: 'n', edit: { type: 'move' } } } }],
};

/** The same chart as code. */
export const SHARES_CODE = `const chart = Elicit({
  width: 380, height: 240,
  data: [{ cat: "A", n: 25 }, { cat: "B", n: 25 }, { cat: "C", n: 25 }, { cat: "D", n: 25 }],
  schema: {
    cat: { type: "categorical", domain: ["A", "B", "C", "D"] },
    n: { type: "quantitative", domain: [0, 100] },
  },
  constraints: [clamp({ min: 0 }), maintainSum({ total: 100, strategy: "redistribute" })],
  marks: [barY({ channels: { x: { field: "cat" }, y: { field: "n", edit: move() } } })],
});
mount(chart.dom());
`;
