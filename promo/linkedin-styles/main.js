/**
 * LinkedIn, landscape (1920 × 1080): the wide video's interfaces, restyled as the
 * pointer goes. Each change rebuilds every chart with a named theme or a look,
 * keeping its data, cross-fades to it and prints a line in the stream.
 */
import { looks } from 'elicitjs';
import { stage } from '../shared/stage.js';
import { budget, flower, map, spiral, scatter, flowchart, sets } from '../shared/cards.js';

const cell = { w: 400, h: 298 };

await stage({
  size: { width: 1920, height: 1080 },
  cards: [
    budget(cell),
    scatter(cell),
    map(cell),
    spiral({ w: 298, h: 298 }),
    flower(cell),
    { ...flowchart({ w: 840, h: 298 }), span: 2 },
    sets(cell),
  ],
  order: ['budget', 'scatter', 'map', 'spiral', 'sets', 'flow', 'flower'],
  streamLines: 3,
  // Gentle changes only: the old style fades out over the new one, and text stays readable.
  styles: [
    { before: 'map', theme: 'economist', line: ['theme', 'economist'] },
    { before: 'sets', theme: 'nyt', line: ['theme', 'nyt'] },
    // The flowchart's gesture types into a new step, which needs the SVG renderer for now.
    { before: 'flow', looks: [looks.rough()], line: ['looks', ['rough']] },
    { before: 'flower', renderer: 'canvas', looks: [looks.sketch({ amount: 0.7, grain: 0.3 })], line: ['looks', ['sketch']] },
    { before: 'end', hold: 1000, line: ['theme', 'dd'] }, // back to the opening style
  ],
});
