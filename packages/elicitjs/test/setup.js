// Runs before every test file: every test leaves the page empty.
import { afterEach, vi } from 'vitest';
import { cleanup } from './helpers.js';

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});
