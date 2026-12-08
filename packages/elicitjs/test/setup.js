// Runs before every test file. Test files share one worker, one jsdom page and one
// copy of the library, so each file starts from the same state here and every test
// leaves the page empty.
import { afterEach, vi } from 'vitest';
import { setWarnings } from '../src/index.js';
import { cleanup } from './helpers.js';

// Warnings on, and nothing counted as already given by an earlier file.
setWarnings(true);

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});
