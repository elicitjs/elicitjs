/**
 * The playground's starting specs. Each is a complete JSON spec, small enough to
 * read in one screen, and each leaves something obvious to add.
 */
export type PlaygroundExample = {
  id: string;
  title: string;
  /** One line on what it asks. */
  blurb: string;
  /** The gesture to try on the chart. */
  try: string;
  spec: Record<string, unknown>;
};

export const EXAMPLES: PlaygroundExample[] = [
  {
    id: 'bars',
    title: 'Drag the bars',
    blurb: 'A bar per party. `move` on `y` lets people set each share.',
    try: 'Drag a bar up or down.',
    spec: {
      title: 'What share of the vote will each party get?',
      width: 420,
      height: 260,
      data: [
        { party: 'Red', share: 38 },
        { party: 'Blue', share: 34 },
        { party: 'Green', share: 28 },
      ],
      schema: {
        party: { type: 'categorical' },
        share: { type: 'quantitative', domain: [0, 100] },
      },
      marks: [
        {
          type: 'barY',
          fill: '#50AEB7',
          channels: {
            x: { field: 'party' },
            y: { field: 'share', edit: { type: 'move' } },
          },
        },
      ],
    },
  },
  {
    id: 'split',
    title: 'Split 100',
    blurb: '`maintainSum` keeps the total at 100, so raising one bar lowers the others.',
    try: 'Drag any bar. The others make room.',
    spec: {
      width: 420,
      height: 260,
      data: [
        { option: 'A', points: 25 },
        { option: 'B', points: 25 },
        { option: 'C', points: 25 },
        { option: 'D', points: 25 },
      ],
      schema: {
        option: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
        points: { type: 'quantitative', domain: [0, 100] },
      },
      constraints: [
        { type: 'clamp', field: 'points', min: 0 },
        { type: 'maintainSum', field: 'points', total: 100 },
      ],
      guides: [{ type: 'rule', y: 25, label: 'even split' }],
      marks: [
        {
          type: 'bar',
          fill: '#50AEB7',
          channels: {
            x: { field: 'option' },
            y: { field: 'points', edit: { type: 'move', guide: true } },
          },
        },
      ],
    },
  },
  {
    id: 'sweep',
    title: 'Sweep a curve',
    blurb: 'A line with eight fixed x positions. A sweep sets each y as you pass it.',
    try: 'Press and sweep left to right across the chart.',
    spec: {
      width: 420,
      height: 260,
      data: [
        { year: 0, value: 50 }, { year: 1, value: 50 }, { year: 2, value: 50 }, { year: 3, value: 50 },
        { year: 4, value: 50 }, { year: 5, value: 50 }, { year: 6, value: 50 }, { year: 7, value: 50 },
      ],
      schema: {
        year: { type: 'quantitative', domain: [0, 7] },
        value: { type: 'quantitative', domain: [0, 100] },
      },
      marks: [
        {
          type: 'lineY',
          stroke: '#50AEB7',
          strokeWidth: 3,
          curve: 'catmullRom',
          channels: {
            x: { field: 'year' },
            y: { field: 'value', edit: { type: 'move', pick: 'sweep', guide: true } },
          },
        },
      ],
    },
  },
  {
    id: 'draw',
    title: 'Draw a line',
    blurb: 'No rows to start. `line.draw` mints eight points from one drag.',
    try: 'Press and drag across the chart to draw.',
    spec: {
      width: 420,
      height: 280,
      data: [],
      schema: {
        s: { type: 'categorical' },
        x: { type: 'quantitative', domain: [0, 10] },
        y: { type: 'quantitative', domain: [0, 100] },
      },
      marks: [
        {
          type: 'lineY',
          stroke: '#50AEB7',
          strokeWidth: 3,
          curve: 'catmullRom',
          channels: {
            series: { field: 's' },
            x: { field: 'x' },
            y: { field: 'y' },
          },
          edits: [{ type: 'line.draw', along: 'x', value: 'y', series: 's', samples: 8 }],
        },
      ],
    },
  },
  {
    id: 'points',
    title: 'Place points',
    blurb: '`create` adds a row where you click. `count` stops at eight.',
    try: 'Click to add a point. Drag one to move it.',
    spec: {
      width: 400,
      height: 280,
      data: [{ x: 30, y: 30 }],
      schema: {
        x: { type: 'quantitative', domain: [0, 100] },
        y: { type: 'quantitative', domain: [0, 100] },
      },
      constraints: [{ type: 'count', max: 8 }],
      marks: [
        {
          type: 'point',
          fill: '#2B5D87',
          size: 8,
          channels: {
            x: { field: 'x', edit: { type: 'move' } },
            y: { field: 'y', edit: { type: 'move' } },
          },
          edits: [{ type: 'create' }],
        },
      ],
    },
  },
  {
    id: 'slider',
    title: 'A slider widget',
    blurb: 'A widget is a whole survey question. Its options sit under `widget`.',
    try: 'Drag the handle.',
    spec: {
      widget: {
        type: 'slider',
        question: 'How likely is rain tomorrow?',
        domain: [0, 100],
        value: 40,
        width: 420,
      },
      caption: '0 means it will stay dry. 100 means it will rain.',
    },
  },
];

/** A blank chart to start from. */
export const BLANK: Record<string, unknown> = {
  width: 420,
  height: 260,
  data: [],
  schema: {},
  marks: [],
};
