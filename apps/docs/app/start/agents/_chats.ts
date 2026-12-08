// The coding-agents page's setup prompt, and the cards it puts in its example
// chats. Each card is a JSON spec, the form an agent sends to ask_with_visual.

export const setupPrompt = `Help me set up Elicit.js for my agent.

1. Add the Elicit.js MCP server to my client. It runs with: npx -y elicitjs-mcp
   Set ELICITJS_MCP_MODE to "chat" if you will ask me questions in this chat,
   or "build" if you are writing Elicit.js into this project.
2. If we are in a project folder, run: npx -y elicitjs-mcp setup
   so every agent here reads the Elicit.js skill.
3. Check it works: list the Elicit.js widgets.
4. Then ask me something with a chart: how I split my week between
   work, sleep, people and play.`;

export const budget = {
  widget: {
    type: 'allocation',
    question: 'How would you split next quarter’s budget?',
    options: ['Hiring', 'Marketing', 'Tools', 'Travel'],
    total: 100,
  },
};

export const forecast = {
  title: 'Weekly sign-ups, the next 10 weeks',
  caption: 'Draw the line from left to right. Draw again to redo a stretch.',
  width: 440,
  height: 300,
  margins: { top: 14, right: 16, bottom: 30, left: 40 },
  data: [],
  schema: {
    s: { type: 'categorical' },
    week: { type: 'quantitative', domain: [1, 10] },
    signups: { type: 'quantitative', domain: [0, 500] },
  },
  marks: [
    {
      type: 'lineY',
      stroke: '#50AEB7',
      strokeWidth: 3,
      curve: 'catmullRom',
      channels: { series: { field: 's' }, x: { field: 'week' }, y: { field: 'signups' } },
      edits: [{ type: 'line.draw', along: 'x', value: 'y', series: 's', samples: 10 }],
    },
  ],
};

export const feeling = {
  title: 'How do you feel about the launch?',
  caption: 'Drag the mouth up or down, and an eye sideways.',
  width: 300,
  height: 320,
  margins: { top: 12, right: 12, bottom: 12, left: 12 },
  data: [{ valence: 0, arousal: 0 }],
  schema: {
    valence: { type: 'quantitative', domain: [-1, 1] },
    arousal: { type: 'quantitative', domain: [-1, 1] },
  },
  marks: [
    {
      type: 'face',
      channels: {
        mouthCurve: { field: 'valence', edit: { type: 'slide', axis: 'y', increase: 'up' } },
        eyeScale: { field: 'arousal', edit: { type: 'slide', axis: 'x', increase: 'right' } },
      },
    },
  ],
};

const LIKELIHOOD = ['Very unlikely', 'Unlikely', 'Somewhat unlikely', 'Toss-up', 'Somewhat likely', 'Likely', 'Very likely'];

export const gauge = {
  title: 'Will we ship by March?',
  caption: 'Drag the needle.',
  width: 380,
  height: 255,
  margins: { top: 64, right: 80, bottom: 20, left: 80 },
  axes: false,
  overflow: 'visible',
  data: [{ chance: 'Toss-up' }],
  schema: { chance: { type: 'ordinal', domain: LIKELIHOOD } },
  marks: [
    {
      type: 'axisRadial',
      outerRadius: 110,
      bands: true,
      bandWidth: 22,
      tickSize: 0,
      tickPadding: 18,
      fontSize: 8,
      channels: {
        theta: { field: 'chance', scale: { range: [180, 0] } },
        fill: { field: 'chance', scale: { scheme: 'dddiverging' } },
      },
    },
    {
      type: 'needle',
      length: 95,
      fill: '#EE7B5E',
      channels: { theta: { field: 'chance', scale: { range: [180, 0] }, edit: { type: 'rotate', pivot: 'mark', fold: false, pick: 'direct' } } },
    },
    {
      type: 'text',
      fontSize: 14,
      dy: 32,
      channels: { text: { field: 'chance' }, textAnchor: { value: 'middle' }, lineAnchor: { value: 'middle' } },
    },
  ],
};

export const diagram = {
  title: 'What drives churn?',
  caption: 'Drag a node to move it. Click empty space to add one. Shift-drag from one node to another to link them. Double-click a label to rename it.',
  width: 460,
  height: 300,
  margins: { top: 24, right: 24, bottom: 24, left: 24 },
  axes: false,
  schema: {
    structure: 'network',
    tables: {
      nodes: {
        id: { type: 'categorical', key: true, open: true },
        label: { type: 'categorical', open: true },
        x: { type: 'quantitative', domain: [0, 100] },
        y: { type: 'quantitative', domain: [0, 100] },
      },
      links: { source: { type: 'source' }, target: { type: 'target' } },
    },
  },
  data: {
    nodes: [
      { id: 'n1', label: 'Price', x: 20, y: 72 },
      { id: 'n2', label: 'Onboarding', x: 22, y: 26 },
      { id: 'n3', label: 'Churn', x: 78, y: 50 },
    ],
    links: [{ source: 'n1', target: 'n3' }],
  },
  marks: [
    { type: 'link', inset: 3, stroke: '#94A5B3', strokeWidth: 1.5 },
    {
      type: 'node',
      size: 10,
      fill: '#50AEB7',
      edits: [
        { type: 'network.connect', when: 'shift' },
        { type: 'create', defaults: { label: 'New idea' } },
        { type: 'remove', when: 'alt' },
      ],
      channels: {
        x: { field: 'x', edit: { type: 'move', channels: ['x', 'y'], when: 'noShift' } },
        y: { field: 'y' },
        text: { field: 'label', edit: { type: 'editText' } },
      },
    },
  ],
};

export const ranking = {
  widget: {
    type: 'ranking',
    question: 'Rank these features by how much you would use them',
    options: ['Offline mode', 'Shared lists', 'Reminders', 'Dark theme', 'Export'],
  },
};

export const rankingCode = `import { Elicit, compile } from "elicitjs";

const chart = Elicit(compile({
  widget: {
    type: "ranking",
    question: "Rank these features by how much you would use them",
    options: ["Offline mode", "Shared lists", "Reminders", "Dark theme", "Export"],
  },
}));
document.querySelector("#feature-rank").append(chart.dom());

// The rows are the answer: save them with the rest of the survey.
chart.on("change", (rows) => survey.save("featureRank", rows));`;
