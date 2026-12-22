/**
 * LinkedIn, portrait (1080 × 1350): six interfaces in a 2 × 3 grid.
 * Cards come from ../shared/cards.js; words and pace from ../shared/stage.js,
 * overridden here where this video differs.
 */
import { stage } from '../shared/stage.js';
import { budget, dial, trend, face, tokens, guess } from '../shared/cards.js';

const wide = { w: 430, h: 238 };
const square = { w: 260, h: 238 };

await stage({
  size: { width: 1080, height: 1350 },
  cards: [budget(wide), dial(square), trend(wide), face(square), tokens(wide), guess(wide)],
  streamLines: 3,
});
