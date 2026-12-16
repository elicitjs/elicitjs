import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ui.network(options?)",
    json: false,
    summary: (
      <>
        Builds the icons, menu and grips for a node-link chart from the edits that the chart&rsquo;s spec names. <code className="inline">ui.network()</code> requires a dataset with <code className="inline">structure: "network"</code>, and logs a warning on any other dataset.
      </>
    ),
    signatures: [
      "ui.attach(chart, [ui.network()])",
      "ui.network({ links: false, menu: { channel: \"stroke\" } })",
      "ui.network({ links: { items: [{ icon: \"minus\", label: \"Weaken\", onClick: (view) => … }] } })",
      "ui.network({ edits: { unlink: \"cut\" } })",
    ],
    options: [
      { name: "ports", type: "boolean", default: "true", desc: "Shows icons beside a port. + adds a node on the port's side, linked from the port's node. The link icon connects to a node already on the board. The detach icon shows where a link is docked at the port." },
      { name: "links", type: "boolean | { items }", default: "true", desc: <>Shows icons beside a link, at the point the pointer reaches: reverse, + to put a new node on the link at that point, and remove. <code className="inline">items</code> adds your own icons after the built-in icons, each shaped like a <a href="/ui#actions"><code className="inline">ui.actions</code></a> item: <code className="inline">{'{ icon, label, tone?, show?, edit?, onClick? }'}</code>. <code className="inline">onClick</code> receives the link&apos;s view.</> },
      { name: "menu", type: "boolean | { channel }", default: "true", desc: <>Turns on the right-click menu. <code className="inline">channel</code> names the node channel that the menu takes its categories from, and defaults to a categorical <code className="inline">fill</code>.</> },
      { name: "resize", type: "boolean", default: "true", desc: <>Draws resize grips on a node mark that encodes a field on <code className="inline">width</code> or <code className="inline">height</code>.</> },
      { name: "edits", type: "{ connect?, rewire?, reverse?, unlink?, remove?, create? }", default: "found by what each edit does", desc: <>Names the edit behind each action, by the edit&apos;s <code className="inline">name</code>. <code className="inline">unlink</code> removes a link, <code className="inline">remove</code> removes a node and <code className="inline">create</code> adds a node.</> },
    ],
  },
];
