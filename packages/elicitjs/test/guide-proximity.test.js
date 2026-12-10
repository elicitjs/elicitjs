// guides.proximity: the catchment ring of a named mark, its paint and its options.
import { describe, it, expect } from 'vitest';
import { guides, setWarnings } from '../src/index.js';
import { resolveTheme } from '../src/core/theme.js';
import { tick } from './helpers.js';

setWarnings(false);

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('guides.proximity', () => {
    const ring = (theme, options = {}) => guides.proximity({ mark: 'm', ...options })
        .build([], {}, 0, 0, { ui: { session: { m: { px: 10, py: 10, threshold: 20 } } }, theme })[0];

    it('takes its paint from the theme', () => {
        const node = ring(resolveTheme({ constraint: { color: '#123456' }, guide: { catchment: { dash: '1 1', opacity: 0.8 } } }));
        expect(node.stroke).toBe('#123456');
        expect(node.strokeDasharray).toBe('1 1');
        expect(node.opacity).toBe(0.8);
        expect(ring(resolveTheme('dark')).stroke).toBe(resolveTheme('dark').constraint.color);
    });

    it('an option still wins', () => {
        expect(ring(resolveTheme('dark'), { stroke: 'teal' }).stroke).toBe('teal');
    });
});

describe('guides.proximity({ mark })', () => {
    it('draws the named mark\'s catchment', () => {
        const nodes = guides.proximity({ mark: 'm' })
            .build([], {}, 0, 0, { ui: { session: { m: { px: 10, py: 10, threshold: 20 } } }, theme: resolveTheme({}) });
        expect(nodes.length).toBeGreaterThan(0);
    });

    it('`target` is unknown and warns', async () => {
        const seen = await warned(() => { guides.proximity({ target: 'm' }); });
        expect(seen.some((m) => m.includes('target'))).toBe(true);
        expect(seen.some((m) => m.includes('needs `mark`'))).toBe(true);
    });

    it('proximity() with no options does not throw', () => {
        expect(() => guides.proximity()).not.toThrow();
    });
});
