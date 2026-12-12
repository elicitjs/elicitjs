import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "chart.undo() · chart.redo()",
    json: false,
    summary: (
      <>
        Every chart on the dataset shares its history. Undo restores the snapshot from before a gesture or a group of writes.
      </>
    ),
    signatures: [
      "chart.transaction(run) → void",
      "chart.transaction() → () => void",
      "chart.undo() → boolean",
      "chart.redo() → boolean",
      "chart.canUndo() → boolean",
      "chart.canRedo() → boolean",
    ],
    options: [
      {
        name: "transaction(run) / transaction()",
        type: "→ void / () => void",
        default: "—",
        desc: "Group several writes into one step. Use a synchronous callback or call the returned closer when the gesture ends.",
      },
      {
        name: "gesture",
        type: "—",
        default: "—",
        desc: "A drag commits on every pointermove, so a per-commit history would replay the drag backwards one pixel at a time. A transaction opens when a gesture starts and closes when it ends; the first commit inside it records the pre-gesture state, once. A click, a keyboard nudge, and a typed commit are each their own step.",
      },
      {
        name: "undo() / redo()",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Whether it actually moved — <code className="inline">false</code> at the end of the stack. Both fire the ordinary <code className="inline">change</code> notification: downstream, an undo is just the data changing.
          </>
        ),
      },
      {
        name: "canUndo() / canRedo()",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            For a button’s disabled state. Re-check them on <code className="inline">change</code>, after edits, undo and redo. Refresh them yourself after <code className="inline">setData()</code>.
          </>
        ),
      },
      {
        name: "what a snapshot holds",
        type: "data + schema + size",
        default: "—",
        desc: (
          <>
            Not just the rows. <code className="inline">edit.axis.*</code> writes the schema’s <b>domain</b> and can grow the chart, so undoing a category-add has to put the domain, the rows <i>and</i> the size back.
          </>
        ),
      },
      {
        name: "a new edit drops the redo branch",
        type: "—",
        default: "—",
        desc: "The usual linear-history rule: undo twice, then edit, and the future you undid past is gone.",
      },
      {
        name: "setData() clears it",
        type: "—",
        default: "—",
        desc: (
          <>
            A reseed is a new starting point, not an edit — there is nothing sensible to undo back to, and undoing past it would resurrect rows the caller replaced, under a <a href="/editing/existence#seed">lock</a> that no longer covers them.
          </>
        ),
      },
      {
        name: "depth",
        type: "100 gestures",
        default: "—",
        desc: "The oldest step falls off the end.",
      },
    ],
    returns: (
      <>
        History belongs to the <b>dataset</b>. Charts over one dataset share one history, so an undo steps back the last gesture in any of them; a chart&rsquo;s size is put back on the chart that changed it. Charts over separate datasets each keep their own. See <a href="/dataset#history">Datasets &amp; linked charts</a>.
      </>
    ),
  },
  {
    name: "Keyboard editing",
    json: false,
    summary: (
      <>
        Keyboard nudge is always on — there is no option to disable it. Any node carrying a direct edit is focusable (<code className="inline">tabindex=0</code>, <code className="inline">role="button"</code>), and an arrow key on it dispatches a <b>nudge</b> that goes through the edit’s own <code className="inline">apply()</code> — so the keyboard cannot drift from the pointer, because it isn’t a second path. The only chrome option is the browser focus ring below.
      </>
    ),
    options: [
      {
        name: "Arrow keys",
        type: "—",
        default: "—",
        desc: (
          <>
            Move the focused mark along whichever axis carries an edit. On a <b>continuous</b> scale a press is 1% of the domain; on a <b>band</b> or <b>point</b> scale it steps one category, so a ranking moves by rank rather than by pixels.
          </>
        ),
      },
      {
        name: "Shift + arrow",
        type: "—",
        default: "—",
        desc: "A coarse step — 10% of the domain. (No effect on a categorical axis, where one category is already the smallest move.)",
      },
      {
        name: "focusOutline",
        type: "boolean",
        default: "false",
        desc: (
          <>
            The browser’s native focus ring (the blue box after a click or Tab). Off by default — Tab and arrow keys still work; only the outline is suppressed. Set <code className="inline">true</code> when you want the ring visible (e.g. teaching keyboard editing). SVG/D3 renderer only.
          </>
        ),
      },
      {
        name: "Constraints & locks apply",
        type: "—",
        default: "—",
        desc: (
          <>
            Same edit, same dataset invariants: a nudge is clamped, snapped and repaired exactly as the drag is, and a <a href="/editing/existence#seed">locked</a> row is not focusable at all.
          </>
        ),
      },
      {
        name: "One nudge, one undo step",
        type: "—",
        default: "—",
        desc: "A press has no dragstart/dragend to bracket, so it commits as its own transaction — arrow-arrow-arrow then undo three times.",
      },
    ],
    returns: (
      <>
        A nudge steps the value once, as a short drag would. It works for a direct <code className="inline">move()</code>, <code className="inline">slide()</code> or <code className="inline">resize()</code>, for a <code className="inline">rotate()</code> about its own mark, and for the brush edits.
      </>
    ),
  },
];
