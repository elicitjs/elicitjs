import { Fragment, type ReactNode } from 'react';
import recorded from '../app/agents/mcp/_demos/recorded.json';

// The MCP server's tools, prompts and modes, as recorded from the server by
// packages/mcp/scripts/record-demos.js. Run npm run build:mcp to refresh them.

type Input = { name: string; type: string; required: boolean; default?: string; description?: string };
type Tool = { name: string; title: string | null; description: string; readOnly: boolean; inputs: Input[]; modes: string[] };
type Prompt = { name: string; title: string | null; description: string; arguments: { name: string; description?: string; required?: boolean }[] };

const TOOLS = recorded.tools as Tool[];
const PROMPTS = recorded.prompts as Prompt[];
const MODES = recorded.modes as Record<string, { server: string; tools: string[] }>;

const Code = ({ children }: { children: string }) => <code className="inline">{children}</code>;

/** `code` in a docs-side description. */
function inline(text: string): ReactNode {
  return text.split(/(`[^`]+`)/g).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') ? <Code key={i}>{part.slice(1, -1)}</Code> : <Fragment key={i}>{part}</Fragment>,
  );
}

/** `a`, `a and b`, `a, b and c`, each in code. */
const list = (names: string[]) =>
  names.map((n, i) => (
    <span key={n}>
      {i === 0 ? '' : i === names.length - 1 ? ' and ' : ', '}
      <Code>{n}</Code>
    </span>
  ));

/** Each mode with the name a host lists and the tools the server offers in it. */
export function McpModes() {
  return (
    <table>
      <thead>
        <tr>
          <th>Mode</th>
          <th>Server name</th>
          <th>Tools</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(MODES).map(([mode, m]) => (
          <tr key={mode}>
            <td>
              <Code>{mode}</Code>
            </td>
            <td>
              <Code>{m.server}</Code>
            </td>
            <td>{list(m.tools)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * One tool: the description the agent reads, the modes that offer the tool, and its inputs.
 * `inputs` describes an input that the server sends with no description of its own.
 */
export function McpTool({ name, inputs = {} }: { name: string; inputs?: Record<string, string> }) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`No tool "${name}" in app/agents/mcp/_demos/recorded.json`);
  return (
    <div className="mcp-tool">
      <p className="mcp-tool-meta">
        The {list(tool.modes)} {tool.modes.length > 1 ? 'modes offer' : 'mode offers'} <Code>{tool.name}</Code>
        {tool.title ? <>, which hosts list as “{tool.title}”</> : null}.
      </p>
      <blockquote className="mcp-tool-desc">
        <span className="mcp-side-label">Description the agent reads</span>
        {tool.description}
      </blockquote>
      {tool.inputs.length ? (
        <table>
          <thead>
            <tr>
              <th>Input</th>
              <th>Type</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {tool.inputs.map((i) => (
              <tr key={i.name}>
                <td>
                  <Code>{i.name}</Code>
                  {i.required ? <span className="mcp-required"> required</span> : null}
                </td>
                <td>
                  <Code>{i.type}</Code>
                  {i.default ? (
                    <>
                      {' '}
                      defaults to <Code>{i.default}</Code>
                    </>
                  ) : null}
                </td>
                <td>{i.description ?? (inputs[i.name] ? inline(inputs[i.name]) : '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/** The prompts, which hosts that list prompts show as slash commands. */
export function McpPrompts() {
  return (
    <table>
      <thead>
        <tr>
          <th>Prompt</th>
          <th>Title</th>
          <th>Description</th>
          <th>Argument</th>
        </tr>
      </thead>
      <tbody>
        {PROMPTS.map((p) => (
          <tr key={p.name}>
            <td>
              <Code>{p.name}</Code>
            </td>
            <td>{p.title ?? ''}</td>
            <td>{p.description}</td>
            <td>
              {p.arguments.map((a) => (
                <span key={a.name}>
                  <Code>{a.name}</Code>
                  {a.required ? ' (required)' : ''}: {a.description}
                </span>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
