/** The landing page's feature cards: what Elicit.js does, one line each. */
export type Feature = { title: string; text: string; href: string };

export const FEATURES: Feature[] = [
  {
    title: 'Answers as data', href: '/concepts',
    text: 'People drag, draw and click on a chart. You get rows back, typed and checked, with undo and a history of each change.',
  },
  {
    title: 'Gestures to values', href: '/editing',
    text: 'A gesture goes back through the scale that drew the mark, so an answer arrives in your data’s units.',
  },
  {
    title: 'One spec', href: '/json',
    text: 'Data, marks, edits and constraints go in one declarative spec, written in JavaScript or JSON.',
  },
  {
    title: 'Rules that hold', href: '/constraints',
    text: 'Shares that add up to 100, values that stay in range, steps that snap. The rules hold while people drag.',
  },
  {
    title: 'Widgets', href: '/widgets',
    text: 'Likert scales, rankings, sliders, kanban boards, card sorts and flowcharts, each from one call.',
  },
  {
    title: 'Glyphs', href: '/case-studies/glyphs',
    text: 'Build faces, houses and hourglasses from marks, and give any part an edit.',
  },
  {
    title: 'Agents', href: '/start/agents',
    text: 'An MCP server lets an AI agent ask a question with a chart and read the answer.',
  },
  {
    title: 'Any screen', href: '/renderers',
    text: 'SVG or canvas, light or dark, mouse, pen or touch.',
  },
];
