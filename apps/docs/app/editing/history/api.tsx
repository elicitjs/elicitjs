import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "chart.undo() · chart.redo()",
    json: false,
    summary: (
      <>
        Every chart on a dataset shares the dataset&rsquo;s history. An undo restores the snapshot from before the last gesture or group of writes.
      </>
    ),
    signatures: [
      "chart.transaction(run, { actor? }?) → void",
      "chart.transaction({ actor? }?) → () => void",
      "chart.undo() → boolean",
      "chart.redo() → boolean",
      "chart.canUndo() → boolean",
      "chart.canRedo() → boolean",
    ],
    options: [
      {
        name: "transaction(run, options?) / transaction(options?)",
        type: "→ void / () => void",
        default: "—",
        desc: (
          <>
            Groups several writes into one undo step. Pass a synchronous callback, or call the returned function to close the group when your gesture ends. Pass <code className="inline">{'{ actor }'}</code> (<code className="inline">&apos;person&apos;</code> or <code className="inline">&apos;agent&apos;</code>) to attribute the transaction.
          </>
        ),
      },
      {
        name: "gesture",
        type: "—",
        default: "—",
        desc: "A drag commits on every pointer move, so a history of single commits would replay the drag backwards one pixel at a time. Elicit.js opens a transaction when a gesture starts and closes the transaction when the gesture ends. The first commit inside the transaction records the state from before the gesture, once. A click, a keyboard nudge and a typed commit each make their own step.",
      },
      {
        name: "undo() / redo()",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Returns <code className="inline">true</code> when the history moved, and <code className="inline">false</code> at the end of the stack. Both fire the ordinary <code className="inline">change</code> event, so a <code className="inline">change</code> listener receives an undo as new data.
          </>
        ),
      },
      {
        name: "canUndo() / canRedo()",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Use <code className="inline">canUndo()</code> and <code className="inline">canRedo()</code> for a button&rsquo;s disabled state. Check both again on <code className="inline">change</code>, which fires after an edit, an undo and a redo. Check both yourself after <code className="inline">setData()</code>.
          </>
        ),
      },
      {
        name: "what a snapshot holds",
        type: "data + schema + size + touched",
        default: "—",
        desc: (
          <>
            A snapshot holds the rows, the schema, the chart size and the dataset&rsquo;s touched cells (<code className="inline">getTouched()</code>). <code className="inline">edit.axis.*</code> writes the schema&rsquo;s <b>domain</b> and can grow the chart, so undoing a category addition restores the domain, the rows and the size together.
          </>
        ),
      },
      {
        name: "a new edit drops the redo branch",
        type: "—",
        default: "—",
        desc: "History keeps one line of steps. Undo twice and then edit, and the two undone steps are gone.",
      },
      {
        name: "setData() clears it",
        type: "—",
        default: "—",
        desc: (
          <>
            A reseed sets a new starting point, so <code className="inline">setData()</code> clears the history. Undoing past a reseed would bring back rows that the caller replaced, under a <a href="/editing/existence#seed">lock</a> that no longer covers those rows.
          </>
        ),
      },
      {
        name: "depth",
        type: "100 gestures",
        default: "—",
        desc: "History keeps the last 100 steps and drops the oldest step first.",
      },
    ],
    returns: (
      <>
        The <b>dataset</b> owns the history. Charts over one dataset share one history, so an undo steps back the last gesture in any of the charts. An undo restores a chart&rsquo;s size on the chart whose size changed. Charts over separate datasets each keep their own history. See <a href="/dataset#history">Datasets &amp; linked charts</a>.
      </>
    ),
  },
  {
    name: "Keyboard editing",
    json: false,
    summary: (
      <>
        Keyboard nudges are always on, and no option turns them off. Each node that an edit can grab takes keyboard focus (<code className="inline">tabindex=0</code>, <code className="inline">role="button"</code>). An arrow key on a focused node sends a <b>nudge</b> through the edit&rsquo;s own <code className="inline">apply()</code>, so the keyboard and the pointer write values the same way. <code className="inline">focusOutline</code>, below, sets whether the browser draws a focus ring.
      </>
    ),
    options: [
      {
        name: "Arrow keys",
        type: "—",
        default: "—",
        desc: (
          <>
            Move the focused mark along each axis that carries an edit. On a <b>continuous</b> scale, one press moves the mark 1% of the axis length. On a <b>band</b> or <b>point</b> scale, one press steps one category, so a ranking moves by rank.
          </>
        ),
      },
      {
        name: "Shift + arrow",
        type: "—",
        default: "—",
        desc: "Moves the mark 10% of the axis length. On a band or point scale, Shift+arrow steps one category, as an arrow does.",
      },
      {
        name: "focusOutline",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Shows the browser&rsquo;s native focus ring, the blue box after a click or Tab. <code className="inline">focusOutline</code> defaults to <code className="inline">false</code>, which hides the ring while Tab and the arrow keys still work. Set <code className="inline">true</code> to show the ring, for example when you teach keyboard editing. Only the SVG renderer reads <code className="inline">focusOutline</code>.
          </>
        ),
      },
      {
        name: "Constraints & locks apply",
        type: "—",
        default: "—",
        desc: (
          <>
            A nudge runs the same edit and the same dataset invariants as a drag, so Elicit.js clamps, snaps and repairs a nudge as it does a drag. A <a href="/editing/existence#seed">locked</a> row takes no keyboard focus.
          </>
        ),
      },
      {
        name: "Each key press is one undo step",
        type: "—",
        default: "—",
        desc: "A key press has no drag start or drag end to group its commits, so each press commits as its own transaction. Three arrow presses take three undos.",
      },
    ],
    returns: (
      <>
        A nudge moves the value one step, as a short drag would. A nudge reaches <code className="inline">move()</code>, <code className="inline">slide()</code>, <code className="inline">resize()</code> and <code className="inline">rotate()</code> with a <code className="inline">direct</code>, <code className="inline">nearest</code> or <code className="inline">sweep</code> pick, and <code className="inline">edit.stack.edge()</code>. An edit with a <code className="inline">plane</code> or <code className="inline">probe</code> pick and the brush edits take no nudge.
      </>
    ),
  },
];
