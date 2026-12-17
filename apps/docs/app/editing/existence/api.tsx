import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "create(options)",
    json: ['edit.create'],
    summary: "Mints a new row on a click on the plot. create converts the pointer through each positional channel and fills the other fields from defaults and the schema.",
    signatures: [
      "create({ channels, defaults, gesture }) → Edit",
    ],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: "['x','y','xOffset','yOffset']",
        desc: "The positional channels that the pointer sets. create uses only the channels that the mark encodes.",
      },
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: "Values for the non-positional fields of each new row.",
      },
      {
        name: "gesture",
        type: "'click' | 'dblclick'",
        default: "'click'",
        desc: "The gesture on the plot that creates the row. With \"commit\", create runs only when a control or the UI layer fires the edit.",
      },
    ],
  },
  {
    name: "duplicate(options)",
    json: ['edit.duplicate'],
    summary: "Alt+drag copies the row of a mark and drags the copy to a new position. The original row stays unchanged. Dragging a mark in a multi-row selection copies every selected row.",
    signatures: [
      "duplicate({ channels, defaults, mode, when }) → Edit",
    ],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: "positional channels",
        desc: "The positional channels that the drag moves on the copy. channels defaults to every positional channel that the mark encodes: x, y, x1/x2, y1/y2, lon/lat and the offsets.",
      },
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: "Field values that replace the copied row's values.",
      },
      {
        name: "mode",
        type: "'relative' | 'absolute'",
        default: "'relative'",
        desc: "'relative' moves the copy by the pointer's travel since the press, so the copy keeps the grab offset and its spans. 'absolute' puts the copy of a single row at the pointer.",
      },
      {
        name: "when",
        type: "(ctx) => boolean | null",
        default: "when.alt",
        desc: "The predicate that decides when the edit runs. when.alt lets duplicate share a mark with edit.move(). Pass another predicate, or null for a plain drag.",
      },
    ],
  },
  {
    name: "remove(options)",
    json: ['edit.remove'],
    summary: "Deletes the targeted row from the dataset. When the clicked mark belongs to a multi-row selection, remove deletes every selected row that is not locked.",
    signatures: [
      "remove({ pick, threshold, when, gesture, children }) → Edit",
    ],
    options: [
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "—",
        desc: "The predicate that decides when the edit runs, such as when.alt, so that Alt+click deletes while a plain click recolours.",
      },
      {
        name: "gesture",
        type: "string",
        default: "'click'",
        desc: "The gesture that removes the row.",
      },
      {
        name: "children",
        type: "'remove' | 'keep'",
        default: "'remove'",
        desc: (
          <>
            What happens to the nodes inside a removed tree node. <code className="inline">&apos;remove&apos;</code> removes the inner nodes with the node. <code className="inline">&apos;keep&apos;</code> moves the inner nodes up to the removed node&rsquo;s parent, in the removed node&rsquo;s place, or makes them top-level nodes when the removed node has no parent. See <a href="/marks/hierarchy/editing#add-remove">Adding and removing nodes</a>.
          </>
        ),
      },
    ],
  },
  {
    name: "lock",
    json: ['spec'],
    summary: (
      <>
        Sets which rows of the dataset are read-only. A lock belongs to the <b>data</b>, not to a mark or an edit, so <code className="inline">lock</code> sits on the dataset spec beside <code className="inline">data</code> and <code className="inline">schema</code>. The lock holds for every edit from every mark in every chart.
      </>
    ),
    signatures: [
      "lock: \"seed\" | true | ((datum, index, table?, actor?) => boolean)",
    ],
    options: [
      {
        name: "\"seed\" / true",
        type: "string | boolean",
        default: "—",
        desc: (
          <>
            Locks the rows that the chart was <b>seeded</b> with, its <code className="inline">data</code>. Rows that an edit creates stay editable. <code className="inline">setData</code> re-seeds the chart, so <code className="inline">setData</code> also moves the lock to the new rows.
          </>
        ),
      },
      {
        name: "(datum, index, table?, actor?) => boolean",
        type: "function",
        default: "—",
        desc: (
          <>
            Locks rows by their fields, table or the active <code className="inline">actor</code> (<code className="inline">&apos;person&apos;</code>, <code className="inline">&apos;agent&apos;</code> or <code className="inline">&apos;seed&apos;</code>), such as <code className="inline">d ={'>'} d.kind === "actual"</code> or <code className="inline">(d, i, t, actor) ={'>'} d.by !== actor</code>. In a JSON spec, write <code className="inline">{'{ "expr": "datum.by != actor" }'}</code>. Elicit.js calls the predicate again on every render, so an edit that writes a field can lock a row.
          </>
        ),
      },
    ],
    returns: (
      <>
        A lock acts on the data and on the pointer. <b>Data:</b> Elicit.js runs the lock as a dataset invariant on every commit, after every other constraint, so the lock overrides every other repair. A proposal that changes a locked row commits its changes to the free rows and restores the locked row. A proposal that deletes a locked row is rejected. <b>Pointer:</b> a locked row&rsquo;s marks take no grab and show no edit cursor. Proximity picks skip a locked row, so <code className="inline">nearest</code>, <code className="inline">sweep</code> and <code className="inline">draw</code> never target one.
      </>
    ),
  },
  {
    name: "context",
    json: ['spec'],
    summary: "Declares seeded rows as reference rows. Elicit.js draws context rows read-only, and leaves them out of getData(), onChange and the indices that the selection and control() count.",
    signatures: [
      "context: true | ((datum, index, table) => boolean)",
    ],
    options: [
      {
        name: "context: true",
        type: "true",
        desc: "Makes every row in data a context row. Rows you add belong to your answer.",
      },
      {
        name: "context: (d) => boolean",
        type: "Function",
        desc: "Makes context rows of the seeded rows that the predicate accepts. The predicate runs once, over the rows in data.",
      },
    ],
  },
];
