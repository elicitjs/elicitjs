import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "widgets.kanban · flowchart · dataModel · conceptMap · causalMap · decisionTree · stateMachine · architecture · swimlanes · classDiagram · sequence · phases · cardSort · whiteboard",
    json: ['widgets.kanban', 'widgets.flowchart', 'widgets.dataModel', 'widgets.conceptMap', 'widgets.causalMap', 'widgets.decisionTree', 'widgets.stateMachine', 'widgets.architecture', 'widgets.swimlanes', 'widgets.classDiagram', 'widgets.sequence', 'widgets.phases', 'widgets.cardSort', 'widgets.whiteboard'],
    summary: (
      <>
        The board and diagram widgets. Each widget function returns an <code className="inline">ElicitSpec</code>, and each widget has a UI preset, <code className="inline">ui(chart)</code>, that returns the widget&rsquo;s <a href="/ui">UI layer</a> parts for <code className="inline">ui.attach</code>.
      </>
    ),
    signatures: [
      "kanban({ question, columns, onChange }) → ElicitSpec",
      "flowchart({ question, steps, links, onChange }) → ElicitSpec",
      "dataModel({ question, tables, relationships, onChange }) → ElicitSpec",
      "conceptMap({ question, concepts, links, onChange }) → ElicitSpec",
      "causalMap({ question, factors, links, onChange }) → ElicitSpec",
      "decisionTree({ question, tree, onChange }) → ElicitSpec",
      "stateMachine({ question, states, transitions, initial, direction, onChange }) → ElicitSpec",
      "architecture({ question, nodes, relationships, direction, onChange }) → ElicitSpec",
      "swimlanes({ question, lanes, steps, links, direction, onChange }) → ElicitSpec",
      "classDiagram({ question, classes, relations, direction, onChange }) → ElicitSpec",
      "sequence({ question, participants, messages, autonumber, showActivations, onChange }) → ElicitSpec",
      "phases({ question, phases, tasks, links, onChange }) → ElicitSpec",
      "cardSort({ question, cards, categories, open, onChange }) → ElicitSpec",
      "whiteboard({ question, notes, links, onChange }) → ElicitSpec",
      "widgets.kanban.ui(chart) → UiPart[]",
    ],
    options: [
      {
        name: "columns",
        type: "(string | { name, cards })[]",
        default: "To do, Doing, Done",
        desc: (
          <>
            <code className="inline">kanban</code>: the columns, left to right, each with its cards from the top. A string makes an empty column.
          </>
        ),
      },
      {
        name: "steps / links",
        type: "{ id, label, kind, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">flowchart</code>: <code className="inline">kind</code> takes <code className="inline">"terminal"</code>, <code className="inline">"step"</code> or <code className="inline">"decision"</code>, and defaults to <code className="inline">"step"</code>. <code className="inline">id</code> defaults to the label in lower case with dashes. A link names its two steps by id. <code className="inline">x</code> and <code className="inline">y</code> run from 0 to 100, and the widget places a step that has no <code className="inline">x</code> and <code className="inline">y</code> by its links.
          </>
        ),
      },
      {
        name: "tables / relationships",
        type: "{ name, fields }[] / { source, target, label, sourceEnd, targetEnd }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">dataModel</code>: a field takes <code className="inline">{"{ name, type, key }"}</code> with <code className="inline">key</code> set to <code className="inline">"PK"</code>, <code className="inline">"FK"</code> or <code className="inline">""</code>, or a bare name. A relationship joins two fields named <code className="inline">"table.field"</code>. <code className="inline">sourceEnd</code> and <code className="inline">targetEnd</code> take crow&rsquo;s foot names, and default to <code className="inline">"onlyOne"</code> and <code className="inline">"zeroOrMany"</code>.
          </>
        ),
      },
      {
        name: "concepts / links",
        type: "{ id, label, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">conceptMap</code>: a string makes a concept with that label. A link&rsquo;s <code className="inline">label</code> holds the linking phrase.
          </>
        ),
      },
      {
        name: "factors / links",
        type: "{ id, label, x, y }[] / { source, target, sign, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">causalMap</code>: a link runs from cause to effect. <code className="inline">sign</code> takes <code className="inline">"+"</code> or <code className="inline">"-"</code>, and defaults to <code className="inline">"+"</code>.
          </>
        ),
      },
      {
        name: "tree",
        type: "{ label, kind, branch, children }",
        default: "one decision",
        desc: (
          <>
            <code className="inline">decisionTree</code>: the root node, with its <code className="inline">children</code> nested. <code className="inline">kind</code> takes <code className="inline">"decision"</code>, <code className="inline">"chance"</code> or <code className="inline">"outcome"</code>. <code className="inline">branch</code> labels the link from the node&rsquo;s parent.
          </>
        ),
      },
      {
        name: "states / transitions / initial",
        type: "(string | { id, label, kind, color, states })[] / { source, target, event }[] / string | false",
        default: "[] / [] / the first state",
        desc: (
          <>
            <code className="inline">stateMachine</code>: a state with its own <code className="inline">states</code> becomes a composite that holds those states. <code className="inline">kind</code> takes <code className="inline">"state"</code>, <code className="inline">"initial"</code>, <code className="inline">"final"</code> or <code className="inline">"choice"</code>, and defaults to <code className="inline">"state"</code>. A start dot runs to the first state, or to the state that <code className="inline">initial</code> names. <code className="inline">initial: false</code> draws no start dot.
          </>
        ),
      },
      {
        name: "nodes / relationships",
        type: "(string | { id, label, kind, technology, description, external, color, nodes })[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">architecture</code>: <code className="inline">kind</code> takes <code className="inline">"person"</code>, <code className="inline">"system"</code>, <code className="inline">"container"</code>, <code className="inline">"component"</code>, <code className="inline">"database"</code> or <code className="inline">"queue"</code>, and defaults to <code className="inline">"container"</code>. A node with its own <code className="inline">nodes</code> groups those nodes under one heading. <code className="inline">external</code> draws a dashed border.
          </>
        ),
      },
      {
        name: "lanes / steps / links",
        type: "(string | { name, color })[] / { id, label, lane, kind, color }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">swimlanes</code>: a step sits in its <code className="inline">lane</code>. When a step names a lane that <code className="inline">lanes</code> leaves out, the widget adds the lane. <code className="inline">kind</code> takes <code className="inline">"step"</code>, <code className="inline">"decision"</code> or <code className="inline">"terminal"</code>, and defaults to <code className="inline">"step"</code>. <code className="inline">direction</code> takes <code className="inline">"right"</code> or <code className="inline">"down"</code>, and defaults to <code className="inline">"right"</code>.
          </>
        ),
      },
      {
        name: "classes / relations",
        type: "(string | { id, label, stereotype, attributes, methods, color })[] / { source, target, kind, label, sourceMultiplicity, targetMultiplicity }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">classDiagram</code>: <code className="inline">stereotype</code> takes <code className="inline">"interface"</code>, <code className="inline">"abstract"</code>, <code className="inline">"enum"</code> or none. <code className="inline">attributes</code> and <code className="inline">methods</code> each take a list of lines. A relation&rsquo;s <code className="inline">kind</code> takes <code className="inline">"association"</code>, <code className="inline">"inheritance"</code>, <code className="inline">"realization"</code>, <code className="inline">"composition"</code>, <code className="inline">"aggregation"</code> or <code className="inline">"dependency"</code>, and defaults to <code className="inline">"association"</code>.
          </>
        ),
      },
      {
        name: "participants / messages / autonumber / showActivations",
        type: "(string | { name, kind, color })[] / { source, target, label, kind }[] / boolean / boolean",
        default: "[] / [] / false / false",
        desc: (
          <>
            <code className="inline">sequence</code>: participants run left to right. A participant&rsquo;s <code className="inline">kind</code> takes <code className="inline">"participant"</code>, <code className="inline">"actor"</code>, <code className="inline">"database"</code> or <code className="inline">"queue"</code>, and defaults to <code className="inline">"participant"</code>. Messages run top to bottom and name their participants. A message&rsquo;s <code className="inline">kind</code> takes <code className="inline">"sync"</code>, <code className="inline">"async"</code> or <code className="inline">"reply"</code>, and defaults to <code className="inline">"sync"</code>. <code className="inline">showActivations</code> draws a bar from each call to its reply.
          </>
        ),
      },
      {
        name: "phases / tasks / links",
        type: "(string | { name, color })[] / (string | { id, label, phase, section, after, status, color })[] / { source, target }[]",
        default: "[] / [] / []",
        desc: (
          <>
            <code className="inline">phases</code>: the stages run left to right, and the tasks run top to bottom. <code className="inline">after</code> and <code className="inline">links</code> draw optional dependency arrows. <code className="inline">status</code> takes <code className="inline">"todo"</code>, <code className="inline">"doing"</code> or <code className="inline">"done"</code>, and defaults to <code className="inline">"todo"</code>.
          </>
        ),
      },
      {
        name: "cards / categories / open",
        type: "string[] / string[] / boolean",
        default: "[] / [] / true",
        desc: (
          <>
            <code className="inline">cardSort</code>: every card starts in the Unsorted pile. <code className="inline">open: false</code> fixes the categories.
          </>
        ),
      },
      {
        name: "notes / links",
        type: "{ id, label, kind, color, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">whiteboard</code>: <code className="inline">kind</code> takes <code className="inline">"sticky"</code>, <code className="inline">"box"</code> or <code className="inline">"text"</code>, and defaults to <code className="inline">"sticky"</code>. <code className="inline">color</code> takes one of seven names, and defaults to <code className="inline">"yellow"</code>. A string makes a yellow sticky.
          </>
        ),
      },
    ],
  },
];
