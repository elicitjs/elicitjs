import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "widgets.kanban · flowchart · dataModel · conceptMap · causalMap · decisionTree · stateMachine · architecture · swimlanes · classDiagram · sequence · gantt · cardSort · whiteboard",
    json: ['widgets.kanban', 'widgets.flowchart', 'widgets.dataModel', 'widgets.conceptMap', 'widgets.causalMap', 'widgets.decisionTree', 'widgets.stateMachine', 'widgets.architecture', 'widgets.swimlanes', 'widgets.classDiagram', 'widgets.sequence', 'widgets.gantt', 'widgets.cardSort', 'widgets.whiteboard'],
    summary: (
      <>
        Boards and diagrams. Each returns an <code className="inline">ElicitSpec</code>, and each has a UI preset, <code className="inline">ui(chart)</code>, that returns its <a href="/ui">UI layer</a> parts for <code className="inline">ui.attach</code>.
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
      "sequence({ question, participants, messages, autonumber, onChange }) → ElicitSpec",
      "gantt({ question, tasks, today, onChange }) → ElicitSpec",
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
            <code className="inline">kanban</code>: the columns, left to right, each with its cards from the top. A string is an empty column.
          </>
        ),
      },
      {
        name: "steps / links",
        type: "{ id, label, kind, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">flowchart</code>: <code className="inline">kind</code> is <code className="inline">"terminal"</code>, <code className="inline">"step"</code> (default) or <code className="inline">"decision"</code>. <code className="inline">id</code> defaults to the label in lower case with dashes. A link names its steps by id. A step with no <code className="inline">x</code> and <code className="inline">y</code> (0 to 100) is placed by its links.
          </>
        ),
      },
      {
        name: "tables / relationships",
        type: "{ name, fields }[] / { source, target, label, sourceEnd, targetEnd }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">dataModel</code>: a field is <code className="inline">{"{ name, type, key }"}</code> with <code className="inline">key</code> <code className="inline">"PK"</code>, <code className="inline">"FK"</code> or <code className="inline">""</code>, or a bare name. A relationship joins two fields named <code className="inline">"table.field"</code>. Its ends are crow&rsquo;s foot names, <code className="inline">"onlyOne"</code> and <code className="inline">"zeroOrMany"</code> by default.
          </>
        ),
      },
      {
        name: "concepts / links",
        type: "{ id, label, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">conceptMap</code>: a string is a concept with that label. A link&rsquo;s <code className="inline">label</code> is its linking phrase.
          </>
        ),
      },
      {
        name: "factors / links",
        type: "{ id, label, x, y }[] / { source, target, sign, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">causalMap</code>: a link runs from cause to effect. <code className="inline">sign</code> is <code className="inline">"+"</code> (default) or <code className="inline">"-"</code>.
          </>
        ),
      },
      {
        name: "tree",
        type: "{ label, kind, branch, children }",
        default: "one decision",
        desc: (
          <>
            <code className="inline">decisionTree</code>: the root, with its <code className="inline">children</code> nested. <code className="inline">kind</code> is <code className="inline">"decision"</code>, <code className="inline">"chance"</code> or <code className="inline">"outcome"</code>; <code className="inline">branch</code> labels the link from the parent.
          </>
        ),
      },
      {
        name: "states / transitions / initial",
        type: "(string | { id, label, kind, color, states })[] / { source, target, event }[] / string | false",
        default: "[] / [] / the first state",
        desc: (
          <>
            <code className="inline">stateMachine</code>: a state with <code className="inline">states</code> is a composite that holds them. <code className="inline">kind</code> is <code className="inline">"state"</code> (default), <code className="inline">"initial"</code>, <code className="inline">"final"</code> or <code className="inline">"choice"</code>. A start dot runs to the first state, or to the one <code className="inline">initial</code> names; <code className="inline">initial: false</code> draws none.
          </>
        ),
      },
      {
        name: "nodes / relationships",
        type: "(string | { id, label, kind, technology, description, external, color, nodes })[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">architecture</code>: C4 kinds, <code className="inline">"person"</code>, <code className="inline">"system"</code>, <code className="inline">"container"</code> (default), <code className="inline">"component"</code>, <code className="inline">"database"</code> or <code className="inline">"queue"</code>. A node with <code className="inline">nodes</code> is a boundary that holds them. <code className="inline">external</code> draws it grey.
          </>
        ),
      },
      {
        name: "lanes / steps / links",
        type: "(string | { name, color })[] / { id, label, lane, kind, color }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">swimlanes</code>: a step sits in its <code className="inline">lane</code>; a lane a step names that <code className="inline">lanes</code> does not list is added. <code className="inline">kind</code> is <code className="inline">"step"</code> (default), <code className="inline">"decision"</code> or <code className="inline">"terminal"</code>. <code className="inline">direction</code> is <code className="inline">"right"</code> (default) or <code className="inline">"down"</code>.
          </>
        ),
      },
      {
        name: "classes / relations",
        type: "(string | { id, label, stereotype, attributes, methods, color })[] / { source, target, kind, label, sourceMultiplicity, targetMultiplicity }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">classDiagram</code>: <code className="inline">stereotype</code> is <code className="inline">"interface"</code>, <code className="inline">"abstract"</code>, <code className="inline">"enum"</code> or none. Members are lists of lines. A relation&rsquo;s <code className="inline">kind</code> is <code className="inline">"association"</code> (default), <code className="inline">"inheritance"</code>, <code className="inline">"realization"</code>, <code className="inline">"composition"</code>, <code className="inline">"aggregation"</code> or <code className="inline">"dependency"</code>.
          </>
        ),
      },
      {
        name: "participants / messages / autonumber",
        type: "(string | { name, kind, color })[] / { source, target, label, kind }[] / boolean",
        default: "[] / [] / false",
        desc: (
          <>
            <code className="inline">sequence</code>: participants left to right, <code className="inline">kind</code> <code className="inline">"participant"</code> (default), <code className="inline">"actor"</code>, <code className="inline">"database"</code> or <code className="inline">"queue"</code>. Messages top to bottom by name, <code className="inline">kind</code> <code className="inline">"sync"</code> (default), <code className="inline">"async"</code> or <code className="inline">"reply"</code>.
          </>
        ),
      },
      {
        name: "tasks / today",
        type: "(string | { id, label, section, start, end, days, after, milestone, progress, color })[] / boolean | date",
        default: "[] / false",
        desc: (
          <>
            <code className="inline">gantt</code>: dates as <code className="inline">"2026-03-02"</code>, a <code className="inline">Date</code> or ms. With no <code className="inline">start</code>, a task starts after the tasks in <code className="inline">after</code>, else after the task above; with no <code className="inline">end</code>, it lasts <code className="inline">days</code> (3). <code className="inline">progress</code> runs 0 to 1.
          </>
        ),
      },
      {
        name: "cards / categories / open",
        type: "string[] / string[] / boolean",
        default: "[] / [] / true",
        desc: (
          <>
            <code className="inline">cardSort</code>: every card starts unsorted. <code className="inline">open: false</code> fixes the categories.
          </>
        ),
      },
      {
        name: "notes / links",
        type: "{ id, label, kind, color, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">whiteboard</code>: <code className="inline">kind</code> is <code className="inline">"sticky"</code> (default), <code className="inline">"box"</code> or <code className="inline">"text"</code>; <code className="inline">color</code> is one of seven names, <code className="inline">"yellow"</code> by default. A string is a yellow sticky.
          </>
        ),
      },
    ],
  },
];
