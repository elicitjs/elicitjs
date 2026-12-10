// Unit tests run in node; a file that mounts a chart opts into jsdom with a
// `// @vitest-environment jsdom` line at its top. The browser gates
// (`verify:browser`, `check:warnings`) are separate: they need the docs app.
//
// `isolate: false`: the files of a worker share one jsdom page and one copy of the
// library, which takes two thirds off the run. `test/setup.js` runs before each file
// and puts the shared state back. A file that registers a driver takes it out again
// when it ends.
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['test/**/*.test.js'],
        environment: 'node',
        setupFiles: ['test/setup.js'],
        isolate: false,
        // `npm run test:coverage`: which source lines the unit tests reach, in coverage/.
        coverage: {
            provider: 'v8',
            include: ['src/**/*.js'],
            reporter: ['text-summary', 'html', 'json-summary', 'json'],
        },
    },
});
