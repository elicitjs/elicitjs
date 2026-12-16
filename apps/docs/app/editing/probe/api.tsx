import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "anyEdit({ pick: \"probe\", stage, advance })",
    json: ['edit'],
    summary: (
      <>
        A <b>pick</b> that you give an existing edit. The probe runs the edit twice. On <code className="inline">hover</code> or <code className="inline">drag</code>, Elicit.js keeps the proposal as a preview and draws the preview as an inert <b>ghost</b>. On <code className="inline">click</code> or <code className="inline">dragend</code>, Elicit.js commits the same proposal, so the ghost shows exactly what a commit writes. Both gestures commit, so you can drag a knob as well as click to place the knob.
      </>
    ),
    signatures: [
      "rotate({ pick: \"probe\", stage: 0 })          // line follows the pointer; click sets it",
      "move({ pick: \"probe\", advance: false })      // a knob that tracks then settles",
      "create({ pick: \"probe\", advance: false })    // a tentative dot, made real on click",
      "toggle({ pick: \"probe\", channels: [\"x\",\"y\"] })  // preview a cell being (un)picked",
    ],
    options: [
      {
        name: "stage",
        type: "number",
        default: "null",
        desc: "The stage in which the edit runs. Unless advance is false, a commit moves the chart to the next stage, which turns the edit off and keeps the committed value.",
      },
      {
        name: "advance",
        type: "boolean",
        default: "true",
        desc: (
          <>
            Set <code className="inline">false</code> so that a commit leaves the stage unchanged. The edit then stays active for repeated answers.
          </>
        ),
      },
    ],
    returns: (
      <>
        A preview never reaches <code className="inline">onChange</code>, <code className="inline">getData()</code> or the dataset&rsquo;s committed rows. Moving the pointer off the plot discards the proposal. Constraints run on the preview too. The ghost draws a repaired proposal as the constraint repaired it, and a proposal that a constraint rejects clears the ghost.
      </>
    ),
  },
  {
    name: "edit({ stage }) · container.setStage / nextStage / getStage",
    json: false,
    summary: (
      <>
        Add <code className="inline">stage</code> to any edit factory. One check of the current stage decides which edits respond to gestures, set the cursor, take the plot&rsquo;s pick order and draw guides.
      </>
    ),
    signatures: [
      "move({ stage: 1 })            // active only in stage 1",
      "const chart = Elicit({ stage: 0, ... });",
      "chart.getStage() → number",
      "chart.setStage(n)            // set, emit \"stage\", re-render",
      "chart.nextStage()            // setStage(current + 1), stopping at done: one past the last stage an edit declares",
      "chart.on(\"stage\", (n) => …)  // subscribe; returns an unsubscribe fn",
    ],
    options: [
      {
        name: "edit.stage",
        type: "number",
        default: "null",
        desc: "The stage in which the edit runs. When stage is unset, the edit runs in every stage.",
      },
      {
        name: "spec.stage",
        type: "number",
        default: "0",
        desc: "The stage that the chart starts in.",
      },
      {
        name: "spec.stageLabels",
        type: "string[]",
        default: "[]",
        desc: "A caption for each stage. getStageLabel() returns the caption of the current stage.",
      },
      {
        name: "edit.advance",
        type: "boolean",
        default: "true",
        desc: (
          <>
            Whether a committed <a href="#preview">probe</a> edit moves the chart to the next stage. Set <code className="inline">false</code> to answer repeatedly within one stage.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">setStage</code> and <code className="inline">nextStage</code> fire the <code className="inline">stage</code> event and redraw the chart. A stage change also clears the selection and any gesture in progress. An edit outside the current stage takes no gesture, sets no cursor and draws no guide.
      </>
    ),
  },
];
