import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Where things live on the spec",
    summary: (
      <>
        Elicit.js reads the rows, the schema and the constraints from the dataset spec, and the marks from a chart spec. <code className="inline">Elicit(spec)</code> takes both in one object. A mark draws rows from the dataset and declares no <code className="inline">data</code> or domain.
      </>
    ),
    options: [
      {
        name: "schema",
        type: "on the dataset",
        default: "required",
        desc: (
          <>
            Each field’s data type, domain and default. See <a href="/schema">Data schema</a>.
          </>
        ),
      },
      {
        name: "data",
        type: "on the dataset",
        default: "[]",
        desc: "The rows. Every mark in every chart over the dataset draws these rows.",
      },
      {
        name: "marks",
        type: "on a chart",
        default: "[]",
        desc: "The marks that encode fields of the dataset and, through edits, write the fields.",
      },
      {
        name: "constraints",
        type: "on the dataset",
        default: "[]",
        desc: (
          <>
            The rules that check each proposed change to the dataset, from every edit on every mark. An edit’s <code className="inline">constrain</code> option adds a rule for that edit alone. See <a href="/constraints">Constraints</a>.
          </>
        ),
      },
      {
        name: "channels",
        type: "on a mark",
        default: "—",
        desc: (
          <>
            Assigns a field name or a channel spec to each channel. A channel spec can also set <code className="inline">scale</code> or carry an <code className="inline">edit</code>.
          </>
        ),
      },
      {
        name: "edits",
        type: "on a mark",
        default: "—",
        desc: (
          <>
            Edits whose gesture writes several channels at once, such as <code className="inline">edits: [move(["x","y"])]</code>.
          </>
        ),
      },
    ],
  },
  {
    name: "The channel forms",
    json: ['channel'],
    summary: (
      <>
        The five forms a channel takes in a mark’s <code className="inline">channels</code>, and the <code className="inline">edit</code> that makes the channel writable. Scale options are on <a href="/scales">Scales & channels</a>.
      </>
    ),
    options: [
      {
        name: "string or { field }",
        type: "scaled",
        default: "—",
        desc: (
          <>
            <code className="inline">y: "n"</code> and <code className="inline">y: {'{'} field: "n" {'}'}</code> both encode n through the channel’s scale.
          </>
        ),
      },
      {
        name: "{ value }",
        type: "visual constant",
        default: "—",
        desc: (
          <>
            Draws the same visual value for every row, without the scale: <code className="inline">fill: {'{'} value: "red" {'}'}</code>. The mark option <code className="inline">fill: "red"</code> expands to <code className="inline">{'{'} value: "red" {'}'}</code>.
          </>
        ),
      },
      {
        name: "{ datum }",
        type: "data constant",
        default: "—",
        desc: (
          <>
            A constant in the field’s units, converted through the scale: <code className="inline">y: {'{'} datum: 25 {'}'}</code> draws at the position of 25 on y. <code className="inline">{'{'} value: 25 {'}'}</code> draws at pixel 25.
          </>
        ),
      },
      {
        name: "{ field, scale: null }",
        type: "raw",
        default: "—",
        desc: "Draws the field’s value as-is, for a field whose values are colours or pixels.",
      },
      {
        name: "{ fn }",
        type: "derived · read-only",
        default: "—",
        desc: (
          <>
            Computes a visual value from each row and uses the value without a scale: <code className="inline">fill: {'{'} fn: d ={'>'} d.x {'>'} 50 ? "red" : "blue" {'}'}</code>. The mark option <code className="inline">fill: d ={'>'} …</code> expands to <code className="inline">{'{'} fn {'}'}</code>. A <code className="inline">{'{'} fn {'}'}</code> channel takes no <code className="inline">edit</code>. Put the edit on the channel of the field the function reads, and the function re-derives from the committed rows.
          </>
        ),
      },
      {
        name: "{ …, edit }",
        type: "writable",
        default: "—",
        desc: (
          <>
            Converts a gesture into a new value of <code className="inline">field</code> through the channel’s scale and writes the value to the row.
          </>
        ),
      },
    ],
    returns: (
      <>
        An encoding converts a data value into a visual value. An edit converts a gesture into a data value through the same scale.
      </>
    ),
  },
];
