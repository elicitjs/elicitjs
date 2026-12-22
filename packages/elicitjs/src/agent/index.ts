// agent/: the agent boundary for ElicitJS — validation, lossless repair,
// pre-flight elicitation audit, curated catalogs (scoped prompts + JSON Schemas),
// named-segment JSON Patch, and semantic readback diffs.
//
//   import { createCatalog, validateSpec, repairSpec, patchSpec, readback } from 'elicitjs/agent';
//
// Zero Node-only dependencies: runs in browsers, Edge runtimes and Node.
// Kept out of the core visualization grammar so `elicitjs` stays pure and small.

export { validateSpec } from './validate.ts';
export { repairSpec } from './repair.ts';
export { auditSpec, CARD_WIDTH } from './audit.ts';
export { patchSpec } from './patch.ts';
export {
    createCatalog,
    CATALOG_PRESETS,
    WIDGET_PURPOSE,
    BOARD_DATA,
    WIDGET_JSON_COMMON,
} from './catalog.ts';
export {
    ROWS_LIMIT,
    keyFields,
    changes,
    unchanged,
    answerText,
    readback,
} from './readback.ts';
export { exchange } from './exchange.ts';
export { levenshtein, closestKeywords, formatSuggestions } from '../json/fuzzy.ts';
