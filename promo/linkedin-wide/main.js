/**
 * LinkedIn, landscape (1920 × 1080): seven interfaces in a 4-column grid, the
 * flowchart two columns wide. Basic charts (bars, a scatter), a flower glyph, a
 * map, a Du Bois spiral, a diagram and a hierarchy.
 */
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
  // Along the top row, then back along the bottom.
  order: ['budget', 'scatter', 'map', 'spiral', 'sets', 'flow', 'flower'],
  streamLines: 3,
});
