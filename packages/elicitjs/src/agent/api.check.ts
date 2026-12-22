// The compiler's proof that elicitjs/agent does what agent/api.ts declares, as
// ../api.check.ts is for the main entry. Never imported or published.
import * as library from './index.ts';
import type * as Api from './api.ts';

// Every declared export exists, and each has its declared type.
library satisfies Record<keyof typeof Api, unknown>;
library.validateSpec satisfies typeof Api.validateSpec;
library.repairSpec satisfies typeof Api.repairSpec;
library.CARD_WIDTH satisfies typeof Api.CARD_WIDTH;
library.auditSpec satisfies typeof Api.auditSpec;
library.patchSpec satisfies typeof Api.patchSpec;
library.WIDGET_PURPOSE satisfies typeof Api.WIDGET_PURPOSE;
library.BOARD_DATA satisfies typeof Api.BOARD_DATA;
library.WIDGET_JSON_COMMON satisfies typeof Api.WIDGET_JSON_COMMON;
library.CATALOG_PRESETS satisfies typeof Api.CATALOG_PRESETS;
library.createCatalog satisfies typeof Api.createCatalog;
library.ROWS_LIMIT satisfies typeof Api.ROWS_LIMIT;
library.keyFields satisfies typeof Api.keyFields;
library.changes satisfies typeof Api.changes;
library.unchanged satisfies typeof Api.unchanged;
library.answerText satisfies typeof Api.answerText;
library.readback satisfies typeof Api.readback;
library.exchange satisfies typeof Api.exchange;
library.levenshtein satisfies typeof Api.levenshtein;
library.closestKeywords satisfies typeof Api.closestKeywords;
library.formatSuggestions satisfies typeof Api.formatSuggestions;
