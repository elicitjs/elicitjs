#!/usr/bin/env node
/**
 * gen-llms.mjs: write the docs as Markdown for language models, into out/.
 *
 *   node scripts/gen-llms.mjs [outDir]     (build-site.mjs runs it after the export)
 *
 * Writes, next to the static export:
 *   - <route>.md      one page as Markdown: its prose, each example's title and code,
 *                     and its API reference tables
 *   - llms.txt        the llmstxt.org index: every page, grouped as the sidebar groups it
 *   - llms-full.txt   every page's Markdown, in sidebar order
 *
 * Each page.mdx is compiled with @mdx-js/mdx and run against a small JSX runtime that
 * builds a plain tree, which is then printed as Markdown. Live widgets (the intro's
 * walkthrough, the layout explorer) have no text form and are left out. Examples are
 * written in JavaScript; their JSON form is recorded by running them in a browser, so
 * it is not included here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { evaluate } from "@mdx-js/mdx";

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(docsRoot, "app");
const outDir = path.resolve(process.argv[2] || path.join(docsRoot, "out"));
const SITE = "https://elicitjs.github.io";

// Routes the export emits that are not documentation (see build-site.mjs).
const EXCLUDE = new Set(["/test"]);
// Interactive widgets with no text form.
const DROP = new Set(["Walkthrough", "MarkGallery", "LayoutExplorer"]);
const DROP_TAGS = new Set(["script", "style", "select", "canvas", "svg", "button", "input"]);

const libVersion = JSON.parse(
  fs.readFileSync(path.join(docsRoot, "..", "..", "packages", "elicitjs", "package.json"), "utf8"),
).version;

// ---- A JSX runtime that builds a plain tree --------------------------------
const Fragment = Symbol("Fragment");
const node = (type, props) => ({ $: type, props: props || {} });
const runtime = { Fragment, jsx: node, jsxs: node };
const h = (type, props, ...children) =>
  node(type, { ...(props || {}), ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) });
globalThis.__llms = { h, Fragment, mods: {}, comp: (name) => Object.assign(() => null, { llmsName: name }) };

/** Load a .ts/.tsx module under app/ or lib/ (type-only imports, JSX as data). */
async function loadTs(file) {
  const src = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      jsxFactory: "__h",
      jsxFragmentFactory: "__F",
    },
  });
  if (/^\s*import\s/m.test(outputText)) throw new Error(`${file}: runtime imports are not supported`);
  const code = `const __h = globalThis.__llms.h, __F = globalThis.__llms.Fragment;\n${outputText}`;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

// ---- Nav: the page list and its groups --------------------------------------
// The docs' groups, then the Agents section's.
const { SITE: DOCS_NAV, AGENTS: AGENTS_NAV } = await loadTs(path.join(docsRoot, "lib", "nav.ts"));
const NAV = [...DOCS_NAV, ...AGENTS_NAV];

const pageFile = (route) => path.join(appDir, route === "/" ? "" : route.slice(1), "page.mdx");
const mdPath = (route) => (route === "/" ? "/index.md" : `${route}.md`);
const hasMd = (route) =>
  !EXCLUDE.has(route) && (route === "/api" || fs.existsSync(pageFile(route)));

// Pages that have an .md form, in nav order.
const pages = [];
for (const g of NAV) for (const p of g.pages) if (hasMd(p.href)) pages.push({ ...p, group: g.group });
const mdRoutes = new Set(pages.map((p) => p.href));

/** A docs link as an absolute URL: the .md form when there is one. */
function linkUrl(href) {
  if (!href || /^[a-z]+:/i.test(href) || href.startsWith("#")) return href;
  if (!href.startsWith("/")) return href;
  const [p, hash] = href.split("#");
  const route = p.replace(/\/+$/, "") || "/";
  const base = mdRoutes.has(route) ? SITE + mdPath(route) : SITE + (route === "/" ? "/" : route + "/");
  return base + (hash ? "#" + hash : "");
}

// ---- Tree -> Markdown ------------------------------------------------------
const BLOCK = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "pre", "ul", "ol", "li", "blockquote", "table",
  "hr", "div", "section", "details", "summary", "thead", "tbody", "tr", "figure",
]);
const kids = (n) => {
  const c = n?.props?.children;
  return c == null ? [] : Array.isArray(c) ? c.flat(Infinity) : [c];
};
const nameOf = (n) => (typeof n.$ === "function" ? n.$.llmsName || null : null);

/** Resolve function components (other than named markers) until a tag or marker remains. */
function resolve(n) {
  while (n && typeof n === "object" && typeof n.$ === "function" && !n.$.llmsName) n = n.$(n.props);
  return n;
}
const isBlock = (n) => {
  n = resolve(n);
  if (!n || typeof n !== "object") return false;
  if (n.$ === Fragment) return kids(n).some(isBlock);
  return nameOf(n) !== null || BLOCK.has(n.$);
};

const tick = (s) => {
  const run = Math.max(0, ...(s.match(/`+/g) || []).map((m) => m.length));
  const f = "`".repeat(run + 1);
  return run ? `${f} ${s} ${f}` : `${f}${s}${f}`;
};
const textOf = (n) => {
  n = resolve(n);
  if (n == null || n === false || n === true) return "";
  if (typeof n !== "object") return String(n);
  return kids(n).map(textOf).join("");
};

function inline(n) {
  n = resolve(n);
  if (n == null || n === false || n === true) return "";
  if (typeof n !== "object") return String(n).replace(/\s+/g, " ");
  if (Array.isArray(n)) return inlineList(n);
  const t = n.$;
  if (t === Fragment) return inlineList(kids(n));
  if (typeof t === "string" && DROP_TAGS.has(t)) return "";
  if (nameOf(n)) return DROP.has(nameOf(n)) ? "" : inlineList(kids(n));
  const inner = () => inlineList(kids(n));
  switch (t) {
    case "b": case "strong": { const s = inner().trim(); return s ? `**${s}**` : ""; }
    case "i": case "em": { const s = inner().trim(); return s ? `*${s}*` : ""; }
    case "code": case "kbd": return tick(textOf(n).replace(/\s+/g, " "));
    case "a": {
      const s = inner().trim();
      // Downloads point to files. A trailing slash would turn them into routes.
      const href = n.props.download != null && n.props.href?.startsWith("/")
        ? SITE + n.props.href
        : linkUrl(n.props.href);
      return href ? `[${s}](${href})` : s;
    }
    case "img": return `![${n.props.alt || ""}](${linkUrl(n.props.src)})`;
    case "br": return " ";
    case "wbr": return "";
    default: return inner();
  }
}
function inlineList(list) {
  let out = "";
  let prevEl = false;
  for (const c of list) {
    const r = resolve(c);
    const s = inline(r);
    if (!s) continue;
    const el = r && typeof r === "object";
    // Adjacent elements in a card (<b>Title</b><span>blurb</span>) need a gap.
    if (prevEl && el && (r.$ === "span" || r.$ === "div") && !/\s$/.test(out) && !/^\s/.test(s)) out += " ";
    out += s;
    prevEl = el;
  }
  return out;
}

const indent = (s, pad) => s.split("\n").map((l, i) => (i && l ? pad + l : l)).join("\n");

function table(n) {
  const rows = [];
  const walk = (x) => {
    x = resolve(x);
    if (!x || typeof x !== "object") return;
    if (x.$ === "tr") rows.push(kids(x).map(resolve).filter((c) => c && (c.$ === "td" || c.$ === "th")));
    else kids(x).forEach(walk);
  };
  walk(n);
  if (!rows.length) return "";
  const cell = (c) => inline(c).trim().replace(/\|/g, "\\|") || " ";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r) => "| " + Array.from({ length: width }, (_, i) => (r[i] ? cell(r[i]) : " ")).join(" | ") + " |";
  const [head, ...body] = rows;
  return [line(head), "| " + Array(width).fill("---").join(" | ") + " |", ...body.map(line)].join("\n");
}

function list(n, ordered) {
  return kids(n)
    .map(resolve)
    .filter((c) => c && c.$ === "li")
    .map((li, i) => {
      const mark = ordered ? `${i + 1}. ` : "- ";
      return mark + indent(blocks(kids(li)), " ".repeat(mark.length));
    })
    .join("\n");
}

/** Blocks for a list of children: runs of inline content become paragraphs. */
function blocks(list, depth = 2) {
  const out = [];
  let run = [];
  const flush = () => {
    // A run of links with no text between them (a row of cards or buttons) is a list.
    const els = run.map(resolve).filter((c) => !(typeof c === "string" && !c.trim()));
    if (els.length > 1 && els.every((c) => c && typeof c === "object") && els.filter((c) => c.$ === "a").length > 1) {
      const items = els.map((c) => inline(c).trim()).filter(Boolean);
      if (items.length) out.push(items.map((s) => `- ${s}`).join("\n"));
      run = [];
      return;
    }
    const s = inlineList(run).trim();
    if (s) out.push(s);
    run = [];
  };
  for (const c of list) {
    if (isBlock(c)) {
      flush();
      const s = block(c, depth);
      if (s && s.trim()) out.push(s.trim());
    } else run.push(c);
  }
  flush();
  return out.join("\n\n");
}

const fence = (code, lang = "") => {
  const run = Math.max(2, ...(code.match(/`{3,}/g) || []).map((m) => m.length));
  const f = "`".repeat(run + 1);
  return `${f}${lang}\n${code.replace(/\s+$/, "")}\n${f}`;
};

function block(n, depth = 2) {
  n = resolve(n);
  if (!n || typeof n !== "object") return inline(n);
  const t = n.$;
  if (t === Fragment) return blocks(kids(n), depth);
  const name = nameOf(n);
  if (name) return component(name, n.props, depth);
  if (typeof t === "string" && DROP_TAGS.has(t)) return "";
  switch (t) {
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
      return "#".repeat(Number(t[1])) + " " + inline(kids(n)).trim();
    case "p": return inlineList(kids(n)).trim();
    case "pre": {
      const code = kids(n).map(resolve).find((c) => c && c.$ === "code");
      const lang = /language-(\S+)/.exec(code?.props?.className || "")?.[1] || "";
      return fence(textOf(code || n), lang);
    }
    case "ul": return list(n, false);
    case "ol": return list(n, true);
    case "blockquote": return blocks(kids(n), depth).split("\n").map((l) => (l ? "> " + l : ">")).join("\n");
    case "table": return table(n);
    case "hr": return "---";
    default: return blocks(kids(n), depth);
  }
}

// ---- The MCP pages' recordings ---------------------------------------------
const MCP_RECORDED = JSON.parse(fs.readFileSync(path.join(appDir, "agents", "mcp", "_demos", "recorded.json"), "utf8"));
/** JSON with two-space indents, and each flat object (a row) on one line. */
const pretty = (v) => JSON.stringify(v, null, 2).replace(/\{\n\s+([^{}\[\]]*?)\n\s*\}/g, (_, body) => `{ ${body.split(/,\n\s+/).join(", ")} }`);
const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");

/** A recorded conversation as a numbered transcript, each call with its input and result. */
function mcpDemo(id) {
  const demo = MCP_RECORDED.demos[id];
  if (!demo) throw new Error(`No MCP demo "${id}"`);
  const parts = [`**Demo: ${demo.title}.** Recorded from the server.`];
  let i = 0;
  for (const s of demo.steps) {
    if (s.hidden) continue;
    i++;
    if (s.kind === "say") { parts.push(`${i}. ${s.who === "person" ? "Person" : "Agent"}: ${s.text}`); continue; }
    const head = s.kind === "call" ? `${i}. Agent calls ${tick(s.tool)}.` : `${i}. ${{ drag: "The person changes the card.", submit: "The person presses Submit.", poll: "The card polls the server.", undo: "The person presses Undo." }[s.action]}`;
    const body = [head + (s.note ? ` ${s.note}` : "")];
    if (s.kind === "call") body.push(fence(pretty(s.args), "json"), `Result${s.isError ? " (error)" : ""}:`, fence(s.text, "text"));
    if (s.message) body.push(`Message: ${s.message}`);
    if (s.reply) body.push(fence(JSON.stringify(s.reply), "json"));
    if (s.context) body.push("Context for the agent:", fence(s.context, "text"));
    parts.push(indent(body.join("\n\n"), "   "));
  }
  return parts.join("\n\n");
}

/** One tool: its description, modes and inputs. */
function mcpTool(name, notes = {}) {
  const t = MCP_RECORDED.tools.find((x) => x.name === name);
  if (!t) throw new Error(`No MCP tool "${name}"`);
  const rows = t.inputs.map((x) => `| ${tick(x.name)}${x.required ? " (required)" : ""} | ${tick(x.type)}${x.default ? `, defaults to ${tick(x.default)}` : ""} | ${esc(x.description || notes[x.name] || "")} |`);
  return [`Modes: ${t.modes.map(tick).join(", ")}.`, `Description the agent reads:`, `> ${t.description}`, ...(rows.length ? [["| Input | Type | Description |", "| --- | --- | --- |", ...rows].join("\n")] : [])].join("\n\n");
}

// ---- Docs components --------------------------------------------------------
let pageState = null;

function component(name, props, depth) {
  if (DROP.has(name)) return "";
  switch (name) {
    case "Section": {
      const title = inline(props.title).trim();
      return `${"#".repeat(depth)} ${title}\n\n${blocks(kids({ props }), depth + 1)}`;
    }
    case "Lead": {
      const s = blocks(kids({ props }), depth);
      if (pageState && !pageState.lead) pageState.lead = s;
      return s;
    }
    case "Example": {
      const parts = [`${"#".repeat(depth)} Example: ${inline(props.title).trim()}`];
      // A string blurb may hold an inline <code> tag; print it as code.
      const blurb = inline(props.blurb).replace(/<code[^>]*>(.*?)<\/code>/g, "`$1`").trim();
      if (blurb) parts.push(blurb);
      const tryIt = inline(props.try).trim();
      if (tryIt) parts.push(`Try: ${tryIt}`);
      parts.push(fence(String(props.code || ""), "javascript"));
      if (pageState) pageState.examples++;
      return parts.join("\n\n");
    }
    case "ApiReference": return apiReference(props.entries || [], depth);
    // The coding-agents page: a prompt to paste, example chats with their card's
    // JSON spec, and the MCP tools in groups.
    case "SetupPrompt": return fence(String(props.text || ""), "text");
    case "AgentChat": {
      const parts = [`You: ${props.prompt}`, `Agent: ${props.reply}`];
      if (props.code) parts.push(fence(String(props.code), "javascript"));
      parts.push(fence(JSON.stringify(props.spec, null, 2), "json"));
      return parts.join("\n\n");
    }
    case "ToolGroups":
      return (props.groups || []).map((g) => `- **${g.title}** (${g.tools.map(tick).join(", ")}): ${g.text}`).join("\n");
    // The MCP pages: conversations and tables recorded from the server.
    case "McpDemo": return mcpDemo(props.id);
    case "McpModes":
      return ["| Mode | Server name | Tools |", "| --- | --- | --- |",
        ...Object.entries(MCP_RECORDED.modes).map(([m, v]) => `| ${tick(m)} | ${tick(v.server)} | ${v.tools.map(tick).join(", ")} |`)].join("\n");
    case "McpTool": return mcpTool(props.name, props.inputs);
    case "McpPrompts":
      return MCP_RECORDED.prompts.map((p) => `- ${tick(p.name)} (${p.title}): ${p.description} Argument: ${p.arguments.map((a) => `${tick(a.name)}, ${a.description}`).join("; ")}`).join("\n");
    default: return blocks(kids({ props }), depth);
  }
}

const EMPTY = new Set(["", "—", "-", "–"]);
function optionsTable(label, nameCol, rows, withDefault) {
  const hasType = rows.some((r) => r.type != null && !EMPTY.has(String(r.type).trim()));
  const hasDefault = withDefault && rows.some((r) => r.default != null && !EMPTY.has(String(r.default).trim()));
  const esc = (s) => s.replace(/\|/g, "\\|");
  const head = [nameCol, ...(hasType ? ["Type"] : []), ...(hasDefault ? ["Default"] : []), "Description"];
  const lines = rows.map((r) => {
    const cells = [tick(r.name)];
    if (hasType) cells.push(r.type != null && !EMPTY.has(String(r.type).trim()) ? tick(r.type) : " ");
    if (hasDefault) cells.push(r.default != null && !EMPTY.has(String(r.default).trim()) ? tick(r.default) : " ");
    cells.push(inline(r.desc).trim() || " ");
    return "| " + cells.map(esc).join(" | ") + " |";
  });
  return [`${label}:`, "", "| " + head.join(" | ") + " |", "| " + head.map(() => "---").join(" | ") + " |", ...lines].join("\n");
}

function apiReference(entries, depth) {
  if (!entries.length) return "";
  const out = [`${"#".repeat(depth)} API reference`];
  for (const e of entries) {
    const parts = [];
    if (e.name) parts.push(`${"#".repeat(depth + 1)} ${tick(e.name)}`);
    if (e.summary) parts.push(inline(e.summary).trim());
    if (Array.isArray(e.json) && e.json.length) parts.push(`JSON keyword: ${e.json.map(tick).join(", ")}`);
    else if (e.json === false) parts.push("No JSON form: this is called in JavaScript.");
    const sigs = e.signatures || (e.signature ? [e.signature] : []);
    if (sigs.length) parts.push(fence(sigs.join("\n"), "ts"));
    if (e.options?.length) parts.push(optionsTable("Options", "Option", e.options, true));
    if (e.channels?.length) parts.push(optionsTable("Channels", "Channel", e.channels, false));
    if (e.returns) parts.push(`Returns / emits: ${inline(e.returns).trim()}`);
    out.push(parts.join("\n\n"));
  }
  return out.join("\n\n");
}

// ---- One MDX page -----------------------------------------------------------
async function renderMdx(route) {
  const file = pageFile(route);
  const dir = path.dirname(file);
  let src = fs.readFileSync(file, "utf8");
  const imports = /^import\s+([\s\S]*?)\s+from\s+["']([^"']+)["'];?[ \t]*$/gm;
  const replaced = [];
  // Imports in fenced examples belong to the reader's program.
  const header = src.split(/^```/m, 1)[0];
  for (const m of header.matchAll(imports)) replaced.push(m);
  for (const m of replaced.reverse()) {
    const [whole, clause, spec] = m;
    const resolved = path.resolve(dir, spec);
    let code;
    if (spec.endsWith(".example.txt")) {
      code = `export const ${clause.trim()} = ${JSON.stringify(fs.readFileSync(resolved, "utf8"))};`;
    } else {
      const names = clause
        .replace(/^type\s+/, "")
        .replace(/[{}]/g, "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const file = [".tsx", ".ts"].map((x) => resolved + x).find((f) => fs.existsSync(f));
      if (file && file.startsWith(appDir + path.sep)) {
        // A page's own module (api.tsx, tables.tsx): load it for real.
        const key = path.relative(appDir, file);
        globalThis.__llms.mods[key] ??= await loadTs(file);
        code = names
          .map((n) => {
            const [from, as = from] = n.split(/\s+as\s+/);
            return `export const ${as} = globalThis.__llms.mods[${JSON.stringify(key)}].${from};`;
          })
          .join("\n");
      } else {
        // A docs component: a named marker the printer knows by name.
        code = names
          .map((n) => {
            const [from, as = from] = n.split(/\s+as\s+/);
            return `export const ${as} = globalThis.__llms.comp(${JSON.stringify(from)});`;
          })
          .join("\n");
      }
    }
    src = src.slice(0, m.index) + code + src.slice(m.index + whole.length);
  }
  const { default: Content } = await evaluate(src, { ...runtime, baseUrl: "file://" + file });
  pageState = { lead: null, examples: 0 };
  const md = blocks([node(Content, {})], 2);
  const state = pageState;
  pageState = null;
  return { md, ...state };
}

// ---- The API index page -------------------------------------------------------
async function renderApiIndex() {
  const text = fs.readFileSync(path.join(docsRoot, "lib", "api-index.generated.ts"), "utf8");
  const tmp = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const { API_INDEX, API_NAMESPACES } = await import(
    "data:text/javascript;base64," + Buffer.from(tmp.outputText).toString("base64")
  );
  const lead =
    "Every keyword Elicit.js exports, by namespace, with its own options and the page that documents it. Universal options (`channels`, `edits`, …) are listed once per namespace.";
  const parts = ["# API index", lead];
  for (const ns of API_NAMESPACES) {
    const entries = API_INDEX.filter((e) => e.namespace === ns.namespace);
    if (!entries.length) continue;
    parts.push(`## ${ns.namespace}`, ns.blurb);
    const universal = [...new Set(entries.flatMap((e) => e.universal || []))];
    if (universal.length) parts.push(`Universal options: ${universal.map(tick).join(", ")}.`);
    parts.push(
      entries
        .map((e) => {
          let s = `- ${tick(e.call)}`;
          if (e.own?.length) s += `: ${e.own.map(tick).join(", ")}`;
          if (e.docs) s += ` ([docs](${linkUrl(e.docs)}))`;
          return s;
        })
        .join("\n"),
    );
  }
  return { md: parts.join("\n\n"), lead, examples: 0 };
}

// ---- Write ------------------------------------------------------------------
const firstSentence = (s) => {
  const plain = (s || "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^(.+?[.!?])(?=\s+[A-Z`(]|$)/.exec(plain);
  return m ? m[1] : plain;
};

const header = (route, examples) => {
  const lines = [`> Source: ${SITE}${route === "/" ? "/" : route + "/"} · Elicit.js ${libVersion}`];
  if (examples)
    lines.push(
      "> Examples name keywords bare (`barY`, `move()`) and call the docs' `mount(node)`. In your code, destructure them from `plot`, `edit`, `elements` or `constraints`, and append `chart.dom()` to the page.",
    );
  return lines.join("\n>\n");
};

if (!fs.existsSync(outDir)) {
  console.error(`No export at ${outDir}. Run build-site.mjs first.`);
  process.exit(1);
}

const rendered = [];
for (const p of pages) {
  const r = p.href === "/api" ? await renderApiIndex() : await renderMdx(p.href);
  let md = r.md.replace(/\n{3,}/g, "\n\n").trim();
  if (!/^# /m.test(md)) md = `# ${p.title}\n\n${md}`;
  // The source line goes right under the page's H1.
  md = md.replace(/^(# .*)$/m, (h1) => `${h1}\n\n${header(p.href, r.examples)}`);
  let desc = firstSentence(r.lead);
  if (!desc) {
    const para = md.split(/\n\n/).find((b) => b && !/^[#>`|-]/.test(b.trim()));
    desc = firstSentence(para);
  }
  const leftover = md.split("\n").filter((l) => /^\s*(import|export)\s/.test(l) || /<\/?[A-Z][A-Za-z]*[\s/>]/.test(l));
  const fenced = (() => {
    // JSX-looking lines outside code fences are a printing bug.
    let inFence = false;
    return md.split("\n").filter((l) => {
      if (/^\s*`{3,}/.test(l)) inFence = !inFence;
      return !inFence && leftover.includes(l);
    });
  })();
  if (fenced.length) console.warn(`  ! ${p.href}: leftover markup:\n    ${fenced.join("\n    ")}`);
  const dest = path.join(outDir, mdPath(p.href));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, md + "\n");
  rendered.push({ ...p, md, desc });
}

// Pages on disk that the nav leaves out (a missing nav entry, most likely).
const listed = new Set(pages.map((p) => p.href));
const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() && !e.name.startsWith("_") ? walk(path.join(d, e.name)) : e.name === "page.mdx" ? [d] : [],
  );
for (const d of walk(appDir)) {
  const route = "/" + path.relative(appDir, d).split(path.sep).join("/");
  const r = route === "/" ? "/" : route;
  if (!listed.has(r) && !EXCLUDE.has(r)) console.warn(`  ! ${r} has a page.mdx but no nav entry; left out`);
}

const summary =
  "Elicit.js is a grammar for visual elicitation: declarative charts that people edit to tell you what they think. Each gesture maps back through the chart's scales and writes the dataset.";

const llms = [`# Elicit.js`, `> ${summary}`];
llms.push(
  [
    `Install with \`npm install elicitjs\` (ESM-only, \`d3\` v7 as a peer dependency). Elicit.js ${libVersion} is alpha: expect breaking changes before 1.0.`,
    "Every page below is also served as Markdown at its `.md` URL. Examples name keywords bare (`barY`, `move()`) and call the docs' `mount(node)`: destructure the keywords from `plot`, `edit`, `elements` or `constraints`, and append `chart.dom()` to your page.",
  ].join("\n\n"),
);
for (const g of NAV) {
  const items = rendered.filter((p) => p.group === g.group);
  if (!items.length) continue;
  llms.push(`## ${g.group}\n\n` + items.map((p) => `- [${p.title}](${SITE}${mdPath(p.href)})${p.desc ? `: ${p.desc}` : ""}`).join("\n"));
}
llms.push(
  "## Agents\n\n" +
    [
      `- [Using Elicit.js with coding agents](${SITE}/start/agents.md): the agent skill, the MCP server and these Markdown files.`,
      `- [Agents & LLMs](${SITE}/agents.md): the \`elicitjs/agent\` SDK, co-authoring with \`exchange(chart)\`, and the MCP server.`,
      `- [The Elicit.js MCP server](${SITE}/agents/mcp.md): setup, asking with a card in a chat, building with an agent, and every tool's inputs.`,
      "- Skill: `node_modules/elicitjs/skills/elicit/SKILL.md` ships with the npm package and matches the installed version. Install it with `npx skills add elicitjs/elicitjs --skill elicit`.",
    ].join("\n"),
);
llms.push(`## Optional\n\n- [Full documentation](${SITE}/llms-full.txt): every page above as one Markdown file, in this order.`);
fs.writeFileSync(path.join(outDir, "llms.txt"), llms.join("\n\n") + "\n");

const full = [
  `# Elicit.js documentation\n\n> ${summary} Elicit.js ${libVersion}. Generated from ${SITE}/; the index is ${SITE}/llms.txt.`,
  ...rendered.map((p) => p.md),
].join("\n\n---\n\n");
fs.writeFileSync(path.join(outDir, "llms-full.txt"), full + "\n");

const kb = (f) => (fs.statSync(path.join(outDir, f)).size / 1024).toFixed(1) + " KB";
console.log(`  ${rendered.length} pages as .md · llms.txt ${kb("llms.txt")} · llms-full.txt ${kb("llms-full.txt")}`);
