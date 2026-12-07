// A production build turns the library's [elicit] warnings off. The browser gates'
// build (scripts/check-changed.mjs) sets NEXT_PUBLIC_ELICIT_WARNINGS=1 to keep them on,
// so check:warnings still has something to read. The published site never sets it.
// Imported by theme.tsx, which the root layout loads on every route before any chart mounts.
import { setWarnings } from '@elicit';

if (process.env.NEXT_PUBLIC_ELICIT_WARNINGS === '1') setWarnings(true);
