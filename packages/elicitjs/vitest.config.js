// Unit tests run in node; a file that mounts a chart opts into jsdom with a
// `// @vitest-environment jsdom` line at its top. `test/setup.js` runs before each
// file. The browser gates (`verify:browser`, `check:warnings`) are separate: they
// need the docs app.
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['test/**/*.test.js'],
        environment: 'node',
        setupFiles: ['test/setup.js'],
    },
});
